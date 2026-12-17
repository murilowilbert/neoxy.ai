const TOKEN_KEY = 'neoxy_auth_token';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export async function apiFetch(
  endpoint: string,
  options: RequestInit & { timeoutMs?: number } = {}
) {
  const { timeoutMs = 10000, ...fetchOptions } = options;
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((fetchOptions.headers as Record<string, string>) || {})
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(endpoint, {
      ...fetchOptions,
      headers,
      signal: controller.signal
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) {
      throw new Error(data.error || `Erro HTTP ${res.status}`);
    }
    return data;
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new Error('A requisição demorou mais que o esperado. Tente novamente.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function apiDownloadBlob(
  endpoint: string,
  options: RequestInit & { timeoutMs?: number } = {},
  fallbackFilename = 'arquivo.bin'
) {
  const { timeoutMs = 25000, ...fetchOptions } = options;
  const token = getToken();
  const headers: Record<string, string> = {
    ...(fetchOptions.body ? { 'Content-Type': 'application/json' } : {}),
    ...((fetchOptions.headers as Record<string, string>) || {})
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(endpoint, {
      ...fetchOptions,
      headers,
      signal: controller.signal
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || `Erro HTTP ${res.status}`);
    }

    const disp = res.headers.get('content-disposition') || '';
    let filename = fallbackFilename;
    const utfMatch = disp.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
    const asciiMatch = disp.match(/filename\s*=\s*"([^"]+)"/i);
    if (utfMatch) {
      try {
        filename = decodeURIComponent(utfMatch[1].trim());
      } catch {
        filename = fallbackFilename;
      }
    } else if (asciiMatch) {
      filename = asciiMatch[1].trim();
    }

    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return filename;
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new Error('O download demorou mais que o esperado. Tente novamente.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
