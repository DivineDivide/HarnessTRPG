import { mount } from 'svelte';
import '@fontsource-variable/archivo-narrow/index.css';
import '@fontsource/spectral/700-italic.css';
import './app.css';
import App from './App.svelte';
import { ready } from './language.svelte';

void ready().then(() => mount(App, { target: document.getElementById('app')! }));
