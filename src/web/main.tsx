import '@fontsource-variable/figtree';
import '@fontsource/bowlby-one/latin-400.css';
import { render } from 'preact';
import { App } from './app.tsx';
import './styles.css';

render(<App />, document.getElementById('app')!);
