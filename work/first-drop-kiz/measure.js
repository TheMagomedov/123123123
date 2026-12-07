(() => {
  const host = document.getElementById('runs');
  const rate = document.getElementById('flow');
  const message = document.getElementById('save');
  const key = 'kaplya-one-zone-volume-v1';
  const fields = [];
  let previous = [];
  let canSave = true;
  try {
    const data = JSON.parse(localStorage.getItem(key) || '[]');
    if (Array.isArray(data)) previous = data;
  } catch { canSave = false; }
  const format = (n) => n.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
  for (let i = 0; i < 3; i++) {
    const row = document.createElement('div');
    row.className = 'run';
    const title = document.createElement('span');
    title.textContent = '№ ' + (i + 1);
    row.appendChild(title);
    for (const [j, label] of ['Время, с', 'Вода, мл'].entries()) {
      const field = document.createElement('input');
      field.type = 'text';
      field.inputMode = 'decimal';
      field.maxLength = 12;
      field.autocomplete = 'off';
      field.setAttribute('aria-label', label + ', проба ' + (i + 1));
      const saved = previous[2 * i + j];
      field.value = typeof saved === 'string' ? saved.slice(0, 12) : '';
      row.appendChild(field);
      fields.push(field);
    }
    host.appendChild(row);
  }
  function update(persist) {
    let seconds = 0, volume = 0, complete = 0, incomplete = 0;
    for (let i = 0; i < fields.length; i += 2) {
      const pair = fields.slice(i, i + 2).map(x => x.value.trim().replace(',', '.'));
      if (pair.every(x => x === '')) continue;
      if (!pair.every(x => /^(?:\d+(?:\.\d+)?|\.\d+)$/.test(x)) || Number(pair[0]) <= 0) {
        incomplete++;
        continue;
      }
      seconds += Number(pair[0]);
      volume += Number(pair[1]);
      complete++;
    }
    rate.textContent = complete ? ('Проб ' + complete + ' из 3. Всего ' + format(volume) + ' мл за ' + format(seconds) + ' с. Расход ' + format(60 * volume / seconds) + ' мл/мин (' + format(3.6 * volume / seconds) + ' л/ч).') : 'Заполни хотя бы одну пробу.';
    if (incomplete) rate.textContent += ' Проверь незавершённые строки. Время должно быть больше нуля.';
    if (persist && canSave) {
      try { localStorage.setItem(key, JSON.stringify(fields.map(x => x.value))); }
      catch { canSave = false; }
    }
    message.textContent = canSave ? 'Записи хранятся в этом браузере, если он разрешает локальное сохранение.' : 'Браузер ограничил сохранение. Сохрани результат снимком экрана.';
  }
  host.addEventListener('input', () => update(true));
  update(false);
})();
