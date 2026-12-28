import { mount } from 'svelte';
import 'allo-font/allo.css';
import 'devicon/devicon.min.css';
import './app.css';
import App from './App.svelte';

const target = document.getElementById('app');
if (!target) {
  throw new Error('Could not find #app element');
}

mount(App, { target });
