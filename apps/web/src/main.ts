import { mount } from 'svelte';
import '@fontsource-variable/archivo-narrow/index.css';
import '@fontsource/spectral/700-italic.css';
import './app.css';
import App from './App.svelte';

mount(App, { target: document.getElementById('app')! });
