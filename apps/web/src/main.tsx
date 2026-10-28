import { Component, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

/** an error in a screen says itself (with a way back to the menu) instead of leaving the page blank */
class Boundary extends Component<{ children: ReactNode }, { error?: Error }> {
  override state: { error?: Error } = {};
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override render() {
    const e = this.state.error;
    if (!e) return this.props.children;
    const menu = () => {
      try {
        sessionStorage.setItem('mp.menu', '1');
      } catch {
        /* private mode */
      }
      location.reload();
    };
    return (
      <div className="loading boot-fail">
        <div>
          <p className="serif">Algo deu errado nesta tela.</p>
          <p className="boot-msg">{String(e.message || e).slice(0, 400)}</p>
          <p>
            <button className="btn primary" onClick={() => location.reload()}>
              Recarregar
            </button>{' '}
            <button className="btn" onClick={menu}>
              Abrir o menu
            </button>
          </p>
        </div>
      </div>
    );
  }
}

createRoot(document.getElementById('root')!).render(
  <Boundary>
    <App />
  </Boundary>,
);
