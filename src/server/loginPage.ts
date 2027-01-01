const MESSAGES: Record<string, string> = {
  senha: 'Senha incorreta.',
  bloqueado: 'Muitas tentativas erradas. Espere 15 minutos e tente de novo.'
}

/** Plain form, no scripts: works with the strict Content-Security-Policy. */
export function loginPage(errorCode: string | null): string {
  const message = errorCode ? MESSAGES[errorCode] ?? '' : ''
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>KageShelf · Entrar</title>
<style>
  * { box-sizing: border-box; }
  body { display: grid; min-height: 100vh; margin: 0; place-items: center; color: #ececef; background: #0e0e10; font: 14px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }
  form { display: grid; gap: 14px; width: min(340px, calc(100% - 40px)); padding: 28px; border: 1px solid rgba(255,255,255,.08); border-radius: 16px; background: #151518; }
  .brand { display: flex; align-items: center; gap: 10px; margin-bottom: 4px; font-size: 17px; font-weight: 650; }
  .mark { display: grid; width: 32px; height: 32px; place-items: center; border-radius: 9px; color: #1a0d12; background: #ff7a9a; font-weight: 800; }
  label { display: grid; gap: 6px; color: #a1a1aa; font-size: 12.5px; }
  input { height: 38px; padding: 0 12px; border: 1px solid rgba(255,255,255,.1); border-radius: 9px; color: inherit; background: #1d1d21; font: inherit; }
  input:focus { border-color: #ff7a9a; outline: none; }
  .remember { display: flex; align-items: center; gap: 8px; color: #ececef; font-size: 13px; cursor: pointer; }
  .remember input { width: 16px; height: 16px; margin: 0; accent-color: #ff7a9a; }
  button { height: 38px; border: 0; border-radius: 9px; color: #1a0d12; background: #ff7a9a; font: inherit; font-weight: 650; cursor: pointer; }
  .error { margin: 0; color: #f2736b; font-size: 13px; }
</style>
</head>
<body>
<form method="post" action="/login">
  <div class="brand"><span class="mark">K</span>KageShelf</div>
  ${message ? `<p class="error" role="alert">${message}</p>` : ''}
  <label>Senha<input type="password" name="password" autocomplete="current-password" autofocus required></label>
  <label class="remember"><input type="checkbox" name="remember" value="1" checked>Lembrar neste navegador</label>
  <button type="submit">Entrar</button>
</form>
</body>
</html>`
}
