(() => {
  const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
  if (tg) {
    tg.ready();
    tg.expand();
  }

  const codeInput = document.getElementById('code');
  const phoneInput = document.getElementById('phone');
  const statusEl = document.getElementById('status');
  const submitBtn = document.getElementById('submit');

  const params = new URLSearchParams(window.location.search);
  let code = params.get('code') || '';
  const startParam = tg && tg.initDataUnsafe ? tg.initDataUnsafe.start_param : '';
  if (!code && startParam) {
    // ?startapp=code_TG-XXXX или ?startapp=TG-XXXX — оба варианта
    code = startParam.indexOf('code_') === 0 ? startParam.slice(5) : startParam;
  }
  codeInput.value = code.toUpperCase();

  function setStatus(text, kind) {
    statusEl.textContent = text;
    statusEl.className = kind || '';
  }

  function digits(value) {
    return (value || '').replace(/\D/g, '');
  }

  function maskPhone(value) {
    let d = digits(value);
    if (d.charAt(0) === '8') d = '7' + d.slice(1);
    if (d && d.charAt(0) !== '7') d = '7' + d;
    d = d.slice(0, 11);

    let out = '+7';
    if (d.length > 1) out += ' (' + d.slice(1, 4);
    if (d.length >= 4) out += ')';
    if (d.length > 4) out += ' ' + d.slice(4, 7);
    if (d.length > 7) out += '-' + d.slice(7, 9);
    if (d.length > 9) out += '-' + d.slice(9, 11);
    return out;
  }

  phoneInput.addEventListener('input', () => {
    phoneInput.value = maskPhone(phoneInput.value);
  });

  submitBtn.addEventListener('click', () => {
    const promo = codeInput.value.trim().toUpperCase();
    const phone = digits(phoneInput.value);

    if (!promo) {
      setStatus('Введите промокод из канала.', 'error');
      return;
    }
    if (phone.length < 10) {
      setStatus('Введите номер телефона полностью.', 'error');
      return;
    }
    if (!tg || typeof tg.sendData !== 'function') {
      setStatus('Откройте это приложение через кнопку в боте Telegram.', 'error');
      return;
    }

    tg.sendData(JSON.stringify({ code: promo, phone: phone }));
    setStatus('Готово! Проверьте сообщение от бота.', 'ok');
    submitBtn.disabled = true;
    setTimeout(() => tg.close(), 1600);
  });
})();
