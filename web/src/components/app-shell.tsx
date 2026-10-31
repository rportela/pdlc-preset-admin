import { useState } from 'react';
import { Menu, PackageOpen, Plus } from 'lucide-react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { cn } from 'cn';

export function AppShell() {
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const title = location.pathname === '/items/new' ? 'Novo item' : location.pathname.startsWith('/items/') ? '' : 'Itens';

  return (
    <div className="app-shell">
      <aside className={cn('sidebar', menuOpen && 'sidebar-open')} aria-label="Navegação principal">
        <Link className="brand" to="/items" aria-label="Preset Admin, início">
          <span className="brand-mark"><PackageOpen size={18} /></span>
          <span><strong>Acme</strong><small>Workspace</small></span>
        </Link>
        <div className="nav-caption">Plataforma</div>
        <nav className="primary-nav" aria-label="Plataforma">
          <NavLink to="/items" className={({ isActive }) => cn('nav-link', isActive && 'nav-link-active')}>
            <PackageOpen size={17} aria-hidden="true" />
            <span>Itens</span>
          </NavLink>
        </nav>
        <div className="sidebar-footer"><span className="avatar">PA</span><span><strong>Preset Admin</strong><small>Catálogo de referência</small></span></div>
      </aside>
      {menuOpen && <button className="sidebar-scrim" aria-label="Fechar menu" onClick={() => setMenuOpen(false)} />}
      <main className="main-column">
        <header className="topbar">
          <button className="menu-toggle" aria-label="Abrir menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>
            <Menu size={19} />
          </button>
          <div className="breadcrumbs"><span>Workspace</span><span className="crumb-divider">/</span><span>{title || 'Detalhe do item'}</span></div>
          <Link className="topbar-action" to="/items/new"><Plus size={16} /> Novo item</Link>
        </header>
        <div className="page-content"><Outlet /></div>
      </main>
    </div>
  );
}
