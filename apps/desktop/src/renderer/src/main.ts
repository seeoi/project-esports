import { mount } from 'svelte';
import App from './App.svelte';
import './app.css';
import { connectState } from './lib/state.svelte.js';

void connectState();

export default mount(App, { target: document.getElementById('app')! });
