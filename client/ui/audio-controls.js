// Mute button and volume slider, shared by the HUD, menu and lobby.

import { el } from './dom.js';

export function audioControls(audio, onChange = () => {}) {
  const mute = el('button', { class: 'btn small', title: 'Mute (M)' });
  const slider = el('input', { type: 'range', min: '0', max: '1', step: '0.05', title: 'Volume' });
  const sync = () => {
    mute.textContent = audio.muted ? 'Sound off' : 'Sound on';
    slider.value = String(audio.volume);
  };
  mute.addEventListener('click', () => {
    audio.unlock();
    audio.setMuted(!audio.muted);
    sync();
    onChange();
  });
  slider.addEventListener('input', () => {
    audio.setVolume(Number(slider.value));
    if (audio.muted && audio.volume > 0) audio.setMuted(false);
    sync();
    onChange();
  });
  slider.addEventListener('change', () => audio.play('click'));
  sync();
  const box = el('div', { class: 'row' }, mute, slider);
  box.sync = sync;
  return box;
}
