// Browser entry point.

import { App } from './app.js';

const app = new App(document.getElementById('app'));
app.start();
window.dustfront = app; // handy for debugging from the console
