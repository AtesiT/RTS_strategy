// Controls reference, shown in the game menu (and mirrored in README.md).

import { el } from './dom.js';

export const CONTROLS = [
  ['W A S D / arrows', 'Move the camera (Shift: faster)'],
  ['Screen edge', 'Scroll'],
  ['Mouse wheel', 'Zoom at the cursor'],
  ['Middle drag', 'Pan'],
  ['Left click / drag', 'Select (Shift adds or removes)'],
  ['Double click', 'Select all of that type on screen'],
  ['Right click', 'Move, attack, harvest, repair or capture; rally point for buildings'],
  ['Shift + right click', 'Queue orders'],
  ['F then click, or Ctrl + right click', 'Attack-move'],
  ['X', 'Stop'],
  ['Z', 'Harvesters return to the refinery'],
  ['U', 'Deploy MCV'],
  ['Q E R T Y G', 'Build/train the icon in that slot (Shift: 5 units)'],
  ['Tab', 'Next build tab'],
  ['C / V / B', 'Rally point / Sell / Repair'],
  ['N', 'Aim the nuclear missile'],
  ['Ctrl (or Alt) + 1…9', 'Save a control group'],
  ['1…9', 'Recall group (twice: center; Shift: add)'],
  ['H / Space', 'Go to base / last alert'],
  ['Alt (hold)', 'Show all health bars'],
  ['Enter', 'Chat'],
  ['M', 'Mute'],
  ['Esc', 'Cancel, deselect, menu'],
];

export function controlsTable() {
  return el('table', { class: 'help-table' },
    el('tbody', {}, CONTROLS.map(([keys, text]) => el('tr', {}, el('td', { text: keys }), el('td', { text })))));
}
