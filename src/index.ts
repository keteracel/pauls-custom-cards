import './cards/gauge-card/gauge-card.js';
import './cards/flow-card/flow-card.js';
import './cards/wind-card/wind-card.js';
import './cards/link-card/link-card.js';
import './cards/pager-card/pager-card.js';
import './cards/redirect-card/redirect-card.js';
import './cards/camera-rotator-card/camera-rotator-card.js';
import './cards/toggle-card/toggle-card.js';
import './cards/schedule-card/schedule-card.js';
import './cards/pet-card/pet-card.js';
import './cards/treatment-card/treatment-card.js';
import './cards/popup-card/popup-card.js';
import './cards/wind-history-card/wind-history-card.js';
import './cards/control-card/control-card.js';

declare global {
  interface Window {
    customCards: Array<{
      type: string;
      name: string;
      description: string;
      preview?: boolean;
      documentationURL?: string;
    }>;
  }
}

window.customCards = window.customCards ?? [];
// Fix #5: guard against double-registration on hot-reload or duplicate resource entries
if (!window.customCards.some(c => c.type === 'paul-gauge-card')) {
  window.customCards.push({
    type: 'paul-gauge-card',
    name: "Paul's Gauge Card",
    description: 'Background-color gauge showing sensor state with configurable level colors and icons.',
    preview: true,
    documentationURL: 'https://github.com/keteracel/pauls-custom-cards',
  });
}

if (!window.customCards.some(c => c.type === 'paul-flow-card')) {
  window.customCards.push({
    type: 'paul-flow-card',
    name: "Paul's Flow Card",
    description: 'Animated pipe-network diagram for heating/cooling systems with configurable topology.',
    preview: true,
    documentationURL: 'https://github.com/keteracel/pauls-custom-cards',
  });
}

if (!window.customCards.some(c => c.type === 'paul-wind-card')) {
  window.customCards.push({
    type: 'paul-wind-card',
    name: "Paul's Wind Card",
    description: 'Compass card showing wind direction and speed, with optional gust and average readouts.',
    preview: true,
    documentationURL: 'https://github.com/keteracel/pauls-custom-cards',
  });
}

if (!window.customCards.some(c => c.type === 'paul-link-card')) {
  window.customCards.push({
    type: 'paul-link-card',
    name: "Paul's Link Card",
    description: 'Icon and title that link to another dashboard or view (or run any tap action).',
    preview: true,
    documentationURL: 'https://github.com/keteracel/pauls-custom-cards',
  });
}

if (!window.customCards.some(c => c.type === 'paul-pager-card')) {
  window.customCards.push({
    type: 'paul-pager-card',
    name: "Paul's Pager Card",
    description: 'Tall arrow buttons on the screen edges (and swipe) to step through a set of views.',
    preview: true,
    documentationURL: 'https://github.com/keteracel/pauls-custom-cards',
  });
}

if (!window.customCards.some(c => c.type === 'paul-redirect-card')) {
  window.customCards.push({
    type: 'paul-redirect-card',
    name: "Paul's Redirect Card",
    description: 'Takes no space. Opening Home Assistant on a wide screen goes to another dashboard instead, e.g. a desktop layout.',
    preview: true,
    documentationURL: 'https://github.com/keteracel/pauls-custom-cards',
  });
}

if (!window.customCards.some(c => c.type === 'paul-camera-rotator-card')) {
  window.customCards.push({
    type: 'paul-camera-rotator-card',
    name: "Paul's Camera Rotator Card",
    description: 'Shows a list of cameras one at a time, moving to the next every few seconds. Tap for the live picture.',
    preview: true,
    documentationURL: 'https://github.com/keteracel/pauls-custom-cards',
  });
}

if (!window.customCards.some(c => c.type === 'paul-toggle-card')) {
  window.customCards.push({
    type: 'paul-toggle-card',
    name: "Paul's Toggle Card",
    description: 'An on/off switch where each state has its own label, colour and icon, e.g. red Heating / blue Cooling.',
    preview: true,
    documentationURL: 'https://github.com/keteracel/pauls-custom-cards',
  });
}

if (!window.customCards.some(c => c.type === 'paul-schedule-card')) {
  window.customCards.push({
    type: 'paul-schedule-card',
    name: "Paul's Schedule Card",
    description: 'A day timeline per row (e.g. weekdays, weekend) of periods kept in helpers. Tap a period to change its times and temperature.',
    preview: true,
    documentationURL: 'https://github.com/keteracel/pauls-custom-cards',
  });
}

if (!window.customCards.some(c => c.type === 'paul-pet-card')) {
  window.customCards.push({
    type: 'paul-pet-card',
    name: "Paul's Pet Card",
    description: 'A pet\'s feeds (e.g. AM and PM) as buttons: tap when fed to record who and when. Resets each day; amber when late.',
    preview: true,
    documentationURL: 'https://github.com/keteracel/pauls-custom-cards',
  });
}

if (!window.customCards.some(c => c.type === 'paul-treatment-card')) {
  window.customCards.push({
    type: 'paul-treatment-card',
    name: "Paul's Treatment Card",
    description: 'Repeating jobs such as flea and worming treatments: who did each last, when, and when it\'s next due.',
    preview: true,
    documentationURL: 'https://github.com/keteracel/pauls-custom-cards',
  });
}

if (!window.customCards.some(c => c.type === 'paul-popup-card')) {
  window.customCards.push({
    type: 'paul-popup-card',
    name: "Paul's Pop-up Card",
    description: 'A row that opens a pop-up of any cards, laid out like a sections dashboard, e.g. all the details and graphs behind a simple card.',
    preview: true,
    documentationURL: 'https://github.com/keteracel/pauls-custom-cards',
  });
}

if (!window.customCards.some(c => c.type === 'paul-wind-history-card')) {
  window.customCards.push({
    type: 'paul-wind-history-card',
    name: "Paul's Wind History Card",
    description: 'Wind speed and gusts, and wind direction, over the last day, from Home Assistant history.',
    preview: true,
    documentationURL: 'https://github.com/keteracel/pauls-custom-cards',
  });
}

if (!window.customCards.some(c => c.type === 'paul-control-card')) {
  window.customCards.push({
    type: 'paul-control-card',
    name: "Paul's Control Card",
    description: 'One device on one card: what it is doing, its switch or boost, and ⚙ settings and (i) details pop-ups.',
    preview: true,
    documentationURL: 'https://github.com/keteracel/pauls-custom-cards',
  });
}
