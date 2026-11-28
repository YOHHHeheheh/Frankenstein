const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

async function parseError(response) {
  let message = `Request failed with status ${response.status}`;
  try {
    const data = await response.json();
    if (typeof data?.detail === 'string') {
      message = data.detail;
    } else if (data?.detail?.error) {
      message = data.detail.error;
    } else if (data?.message) {
      message = data.message;
    }
  } catch {
    // Ignore non-JSON error bodies
  }
  const err = new Error(message);
  err.status = response.status;
  return err;
}

export async function checkHealth() {
  const started = performance.now();
  const response = await fetch(`${API_BASE}/health`);
  const latencyMs = Math.max(1, Math.round(performance.now() - started));
  if (!response.ok) {
    throw await parseError(response);
  }
  const data = await response.json();
  return { ...data, latencyMs };
}

export async function registerMedia(file, issuerName) {
  const formData = new FormData();
  formData.append('file', file);
  if (issuerName && issuerName.trim()) {
    formData.append('issuer_name', issuerName.trim());
  }

  const started = performance.now();
  const response = await fetch(`${API_BASE}/register`, {
    method: 'POST',
    body: formData,
  });
  const latencyMs = Math.max(1, Math.round(performance.now() - started));

  if (!response.ok) {
    throw await parseError(response);
  }
  const data = await response.json();
  return { ...data, clientLatencyMs: latencyMs };
}

export async function verifyMedia(file) {
  const formData = new FormData();
  formData.append('file', file);

  const started = performance.now();
  const response = await fetch(`${API_BASE}/verify`, {
    method: 'POST',
    body: formData,
  });
  const latencyMs = Math.max(1, Math.round(performance.now() - started));

  if (!response.ok) {
    throw await parseError(response);
  }
  const data = await response.json();
  return { ...data, clientLatencyMs: latencyMs };
}
