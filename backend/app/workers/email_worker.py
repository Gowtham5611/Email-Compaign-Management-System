import os
import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Optional
import redis
from celery import Celery
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.logging_config import log_activity
from app.core.security import decrypt_smtp_password
from app.database.database import SessionLocal
from app.database.models.models import (
    Campaign, CampaignRecipient, Template, SMTPSetting,
    CampaignStatus, RecipientStatus
)
from app.services.template_service import TemplateService
from app.services.email_service import EmailService

# Initialize Celery app
celery_app = Celery("email_tasks", broker=settings.REDIS_URL, backend=settings.REDIS_URL)
celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
)

def process_campaign_execution(campaign_id: int):
    """
    Executes an email campaign asynchronously.
    Updates statuses: QUEUED -> SENDING -> COMPLETED / PARTIALLY_COMPLETED / FAILED / CANCELLED.
    Checks cancellation state after each recipient.
    """
    db: Session = SessionLocal()
    try:
        campaign = db.query(Campaign).filter(Campaign.id == campaign_id).first()
        if not campaign:
            log_activity(f"ERROR: Worker campaign ID {campaign_id} not found.", level="error")
            return

        if campaign.status == CampaignStatus.CANCELLED:
            log_activity(f"Campaign {campaign_id} was cancelled before worker start.")
            return

        # Set status SENDING
        campaign.status = CampaignStatus.SENDING
        campaign.started_at = datetime.utcnow()
        db.commit()

        # Load Template
        template = db.query(Template).filter(Template.id == campaign.template_id).first()
        if not template:
            campaign.status = CampaignStatus.FAILED
            db.commit()
            log_activity(f"ERROR: Template for campaign {campaign_id} missing.", level="error")
            return

        # Load user SMTP settings if defined (skipped when DEMO_MODE simulates delivery)
        smtp_user_setting = db.query(SMTPSetting).filter(SMTPSetting.user_id == campaign.user_id).first()
        smtp_config = {}
        if smtp_user_setting and not settings.DEMO_MODE:
            try:
                decrypted_pwd = decrypt_smtp_password(smtp_user_setting.smtp_password)
            except ValueError as err:
                pending_rows = db.query(CampaignRecipient).filter(
                    CampaignRecipient.campaign_id == campaign_id,
                    CampaignRecipient.status.in_([RecipientStatus.PENDING, RecipientStatus.SENDING]),
                ).all()
                for pr in pending_rows:
                    pr.status = RecipientStatus.FAILED
                    pr.error_message = str(err)
                campaign.failed_count = len(pending_rows)
                campaign.status = CampaignStatus.FAILED
                campaign.completed_at = datetime.now(timezone.utc).replace(tzinfo=None)
                db.commit()
                log_activity(f"ERROR: Campaign #{campaign_id} aborted: {err}", level="error")
                return
            smtp_config = {
                "smtp_host": smtp_user_setting.smtp_host,
                "smtp_port": smtp_user_setting.smtp_port,
                "smtp_username": smtp_user_setting.smtp_username,
                "smtp_password": decrypted_pwd,
                "sender_name": smtp_user_setting.sender_name,
                "use_tls": bool(smtp_user_setting.use_tls),
            }

        recipients = db.query(CampaignRecipient).filter(
            CampaignRecipient.campaign_id == campaign_id,
            CampaignRecipient.status == RecipientStatus.PENDING
        ).all()

        log_activity(f"Worker starting campaign execution #{campaign_id} '{campaign.name}' for {len(recipients)} recipients.")

        successful = 0
        failed = 0

        for cr in recipients:
            # Re-fetch campaign status to detect real-time cancellation signal
            db.refresh(campaign)
            if campaign.status == CampaignStatus.CANCELLED:
                log_activity(f"Campaign #{campaign_id} execution halted due to user cancellation.")
                break

            # Mark recipient sending
            cr.status = RecipientStatus.SENDING
            db.commit()

            # Prepare data dictionary for dynamic placeholder interpolation
            merge_data = {
                "name": cr.recipient_name,
                "email": cr.recipient_email,
                "subject": template.subject,
                **(cr.custom_fields or {})
            }

            # Render template subject & body safely
            rendered_subject = TemplateService.render_template(template.subject, merge_data)
            rendered_body = TemplateService.render_template(template.body, merge_data)

            # Send Email
            success, error_msg, retries_used = EmailService.send_single_email(
                recipient_email=cr.recipient_email,
                subject=rendered_subject,
                plain_text_body=rendered_body,
                attachment_path=campaign.attachment_path,
                smtp_config=smtp_config,
                max_retries=settings.MAX_RETRIES
            )

            cr.retry_count = retries_used
            if success:
                cr.status = RecipientStatus.SENT
                cr.sent_at = datetime.utcnow()
                cr.error_message = None
                successful += 1
            else:
                cr.status = RecipientStatus.FAILED
                cr.error_message = error_msg
                failed += 1

            db.commit()
            if not settings.DEMO_MODE:
                time.sleep(0.5)  # Prevent aggressive SMTP throttling

        # Update final campaign status
        db.refresh(campaign)
        if campaign.status != CampaignStatus.CANCELLED:
            campaign.successful_count = db.query(CampaignRecipient).filter(
                CampaignRecipient.campaign_id == campaign_id,
                CampaignRecipient.status == RecipientStatus.SENT
            ).count()
            campaign.failed_count = db.query(CampaignRecipient).filter(
                CampaignRecipient.campaign_id == campaign_id,
                CampaignRecipient.status == RecipientStatus.FAILED
            ).count()
            campaign.completed_at = datetime.utcnow()

            if campaign.failed_count == 0:
                campaign.status = CampaignStatus.COMPLETED
            elif campaign.successful_count > 0:
                campaign.status = CampaignStatus.PARTIALLY_COMPLETED
            else:
                campaign.status = CampaignStatus.FAILED

            db.commit()
            log_activity(f"Campaign #{campaign_id} completed: {campaign.successful_count} sent, {campaign.failed_count} failed.")

    except Exception as e:
        log_activity(f"Unhandled exception in worker executing campaign {campaign_id}: {str(e)}", level="error")
    finally:
        db.close()

@celery_app.task(name="tasks.execute_campaign")
def celery_execute_campaign(campaign_id: int):
    process_campaign_execution(campaign_id)

def _is_redis_available() -> bool:
    """Fast connectivity check so serverless requests never block on an unreachable Redis broker."""
    redis_url = (settings.REDIS_URL or "").strip()
    if not redis_url:
        return False
    is_vercel = bool(os.environ.get("VERCEL") or os.environ.get("VERCEL_ENV"))
    if is_vercel and ("localhost" in redis_url or "127.0.0.1" in redis_url):
        return False
    try:
        client = redis.Redis.from_url(redis_url, socket_connect_timeout=1, socket_timeout=1)
        return bool(client.ping())
    except Exception:
        return False


def recover_interrupted_campaigns(
    db: Session,
    mark_all_in_flight: bool = True,
    stale_after_minutes: int = 15,
) -> int:
    """
    Reconcile QUEUED or SENDING campaigns left unfinished after a server restart or crash.
    Marks unfinished recipients FAILED with a clear restart notice and finalizes campaign state.
    """
    in_flight = (
        db.query(Campaign)
        .filter(Campaign.status.in_([CampaignStatus.QUEUED, CampaignStatus.SENDING]))
        .all()
    )
    if not in_flight:
        return 0

    now = datetime.now(timezone.utc).replace(tzinfo=None)
    cutoff = now - timedelta(minutes=stale_after_minutes)
    recovered = 0

    for campaign in in_flight:
        if not mark_all_in_flight:
            ref_time = campaign.started_at or campaign.created_at
            if ref_time and ref_time > cutoff:
                continue

        unfinished = (
            db.query(CampaignRecipient)
            .filter(
                CampaignRecipient.campaign_id == campaign.id,
                CampaignRecipient.status.in_([RecipientStatus.PENDING, RecipientStatus.SENDING]),
            )
            .all()
        )
        for cr in unfinished:
            cr.status = RecipientStatus.FAILED
            cr.error_message = "Interrupted by server restart before delivery completed."

        db.flush()

        campaign.successful_count = db.query(CampaignRecipient).filter(
            CampaignRecipient.campaign_id == campaign.id,
            CampaignRecipient.status == RecipientStatus.SENT,
        ).count()
        campaign.failed_count = db.query(CampaignRecipient).filter(
            CampaignRecipient.campaign_id == campaign.id,
            CampaignRecipient.status == RecipientStatus.FAILED,
        ).count()
        campaign.completed_at = now
        campaign.status = (
            CampaignStatus.PARTIALLY_COMPLETED
            if campaign.successful_count > 0
            else CampaignStatus.FAILED
        )
        recovered += 1

    if recovered > 0:
        db.commit()
        log_activity(f"Recovered {recovered} interrupted campaign(s) after server restart.", level="warning")
    return recovered


def dispatch_campaign_task(campaign_id: int, background_tasks: Optional[Any] = None):
    """
    Dispatch campaign execution reliably across Celery/Redis, Vercel Serverless, and local dev.
    On Vercel without Redis, runs synchronously in-request so serverless freeze never kills threads.
    """
    if _is_redis_available():
        try:
            celery_execute_campaign.delay(campaign_id)
            log_activity(f"Dispatched campaign #{campaign_id} to Celery queue.")
            return
        except Exception as err:
            log_activity(f"Celery dispatch failed ({err}). Falling back to local execution for campaign #{campaign_id}.")

    is_vercel = bool(os.environ.get("VERCEL") or os.environ.get("VERCEL_ENV"))
    if is_vercel:
        process_campaign_execution(campaign_id)
        log_activity(f"Completed in-request serverless execution for campaign #{campaign_id}.")
        return

    if background_tasks is not None:
        background_tasks.add_task(process_campaign_execution, campaign_id)
        log_activity(f"Scheduled campaign #{campaign_id} via FastAPI BackgroundTasks.")
    else:
        t = threading.Thread(target=process_campaign_execution, args=(campaign_id,), daemon=True)
        t.start()
        log_activity(f"Started threaded background worker for campaign #{campaign_id}.")

