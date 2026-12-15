/**
 * Format authentication API errors into honest, actionable UI feedback.
 * Never blames the email address unless the server explicitly identifies it.
 */
export function formatAuthError(err) {
  if (!err?.response || err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT') {
    return {
      message: 'Something went wrong on our side. Please try again.',
      showSignInLink: false,
      requestId: null,
    };
  }

  const { status, data, headers = {} } = err.response;
  const requestId = data?.request_id || headers['x-request-id'] || null;
  const detailText = typeof data?.detail === 'string' ? data.detail : '';

  if (status === 400) {
    const lowered = detailText.toLowerCase();
    if (lowered.includes('already registered') || lowered.includes('already exists')) {
      return {
        message: 'This email already has an account.',
        showSignInLink: true,
        requestId,
      };
    }
    return {
      message: detailText || 'Please review your input and try again.',
      showSignInLink: false,
      requestId,
    };
  }

  if (status === 401) {
    return {
      message: detailText || 'Invalid email or password.',
      showSignInLink: false,
      requestId,
    };
  }

  if (status === 403) {
    return {
      message: 'Registration is closed.',
      showSignInLink: false,
      requestId,
    };
  }

  if (status === 422) {
    if (Array.isArray(data?.detail) && data.detail.length > 0) {
      const formatted = data.detail
        .map((item) => {
          const pathParts = Array.isArray(item?.loc)
            ? item.loc.filter((part) => part !== 'body')
            : [];
          const field = pathParts.length > 0 ? pathParts.join('.') : 'input';
          const reason = item?.msg || 'invalid value';
          return `${field}: ${reason}`;
        })
        .join('; ');
      return {
        message: `Please fix the following field error(s): ${formatted}.`,
        showSignInLink: false,
        requestId,
      };
    }
    return {
      message: detailText || 'Please check the submitted fields and try again.',
      showSignInLink: false,
      requestId,
    };
  }

  if (status === 429) {
    const retryHeader = headers['retry-after'] || headers['Retry-After'];
    const seconds = Number.parseInt(retryHeader, 10);
    const waitHint = Number.isFinite(seconds) && seconds > 0 ? ` (try again in ${seconds}s)` : '';
    return {
      message: `Too many attempts. Please wait a minute${waitHint}.`,
      showSignInLink: false,
      requestId,
    };
  }

  if (status >= 500) {
    const refNote = requestId ? ` (Ref: ${requestId})` : '';
    return {
      message: `Something went wrong on our side. Please try again.${refNote}`,
      showSignInLink: false,
      requestId,
    };
  }

  return {
    message: detailText || 'Something went wrong on our side. Please try again.',
    showSignInLink: false,
    requestId,
  };
}
