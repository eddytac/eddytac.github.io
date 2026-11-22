const controls = document.querySelectorAll('.view-select button');
for (const control of controls) {
  control.addEventListener('click', () => {
    for (const option of controls) {
      const selected = option === control;
      option.setAttribute('aria-pressed', String(selected));
      document.getElementById(option.dataset.view).hidden = !selected;
    }
  });
}
