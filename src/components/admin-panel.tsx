'use client';
import {formatCollectionTime} from '@/lib/fulfilment';
import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Bell, Grid2x2, List, Lock, LogOut, Megaphone, Minus, Pencil, Plus, RefreshCw, Rows3, Save, Settings, Sparkles, Ticket, Trash2, TrendingDown, TrendingUp, UtensilsCrossed, Users, Wallet } from 'lucide-react';
import { money, categories, type Category, type Meal, type Modifier } from '@/lib/menu';

import {LoyaltyApprovalBadge} from './loyalty-approval-badge';
import { ReportsDashboard } from './reports-dashboard';
import { CustomersPanel,MarketingPanel,LoyaltyPanel,FinancePanel,OrderIntakePanel,SettingsPanel } from './management-panels';
import { NotificationHistoryPanel } from './notification-history-panel';


type AdminSection = 'menu' | 'orders' | 'customers' | 'marketing' | 'notifications' | 'loyalty' | 'reports' | 'finance' | 'settings';

const NAV: { key: AdminSection; label: string; icon: typeof UtensilsCrossed; ready: boolean }[] = [
  { key: 'menu', label: 'Menu & specials', icon: UtensilsCrossed, ready: true },
  { key: 'orders', label: 'Orders', icon: BarChart3, ready: true },
  { key: 'customers', label: 'Customers', icon: Users, ready: true },
  { key: 'marketing', label: 'Marketing & CMS', icon: Megaphone, ready: true },
  { key: 'notifications', label: 'Notifications', icon: Bell, ready: true },
  { key: 'loyalty', label: 'Loyalty', icon: Ticket, ready: true },
  { key: 'reports', label: 'Reports', icon: BarChart3, ready: true },
  { key: 'finance', label: 'Finance', icon: Wallet, ready: true },
  { key: 'settings', label: 'Settings', icon: Settings, ready: true },
];

type AdminOrder = {
  lines: {id:string;name?:string;quantity:number;modifiers?:{name:string}[]}[];
  note:string|null;
  id: string;
  reference: string;
  displayReference:string;
  customerName: string;
  status: string;
  fulfillment: 'collection' | 'delivery' | 'dine_in';
  totalCents: number;
  collectionTime: string;
  building: string | null;
  company: string | null;
  contactNumber: string | null;
  createdAt: string;
};

export function AdminPanel({onLogout,workspace='all',initialSection}:{onLogout?:()=>Promise<void>;workspace?:'all'|'fond'|'operations';initialSection?:'loyalty'|'notifications'}={}) {
  const [locked, setLocked] = useState(true);
  const [checking, setChecking] = useState(true);
  const [code, setCode] = useState('');
  const [role,setRole]=useState<string|null>(null);
  const [canManageOrderIntake, setCanManageOrderIntake] = useState(false);
  const [named,setNamed]=useState(false);
  const [username,setUsername]=useState('');
  const [twoFactorCode,setTwoFactorCode]=useState('');
  const [loginError, setLoginError] = useState('');
  const [tab, setTab] = useState<AdminSection>(workspace==='operations'?'settings':initialSection??'menu');

  const canConfigure=role==='owner'||role==='super-admin';
  const navigation=(workspace==='operations'?NAV.filter(n=>n.key==='settings').map(n=>({...n,label:'Team & settings'})):NAV).filter(n=>n.key!=='settings'||canConfigure);
  const check = useCallback(async () => {
    const res = await fetch('/api/admin/menu', { cache: 'no-store' });
    setLocked(!res.ok);
    if (res.ok) {
      const data = await res.json();
      setRole(data.role);
      setCanManageOrderIntake(data.canManageOrderIntake === true);
    }
  }, []);

  useEffect(() => { check().finally(() => setChecking(false)); }, [check]);

  async function submitCode(e: React.FormEvent) {
    e.preventDefault();
    setLoginError('');
    const res = await fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(named ? {username,password:code,twoFactorCode} : {code}) });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      setLoginError(data?.message ?? 'Incorrect code.');
      return;
    }
    setCode('');
    setTwoFactorCode('');
    await check();
  }

  async function logout() {
    if(onLogout){await onLogout();return;}
    await fetch('/api/admin/logout', { method: 'POST' });
    setLocked(true);
  }

  if (checking) return null;

  if(locked&&onLogout)return <button className="team-back" onClick={onLogout}>Session ended. Return to team sign-in</button>;
  if (locked) {
    return (
      <div className="staff-lock admin-login">
        <form onSubmit={submitCode} className="admin-login-card">
          <div className="admin-login-top"><img src="/hub-assets/hub-logo-stacked.svg" alt="Midpoint Hub" width="85" height="70" /><span className="admin-login-badge">ADMIN PORTAL</span></div>
          <div className="admin-login-icon"><Lock size={24} strokeWidth={1.8}/></div>
          <p className="admin-login-kicker">MIDPOINT HUB</p>
          <h1>Welcome back.</h1>
          <p className="admin-login-intro">Sign in to manage your menu, orders and business.</p>
          <label className="admin-login-mode"><input type="checkbox" checked={named} onChange={e=>{setNamed(e.target.checked);setCode('');setLoginError('');}}/> <span>Sign in with a named account</span></label>
          {named && <label className="admin-login-field">Username<input value={username} onChange={e=>setUsername(e.target.value)} autoComplete="username" placeholder="Your username"/></label>}
          <label className="admin-login-field">{named?'Password':'Admin access code'}<input type="password" autoFocus value={code} onChange={(e) => setCode(e.target.value)} autoComplete={named?'current-password':'off'} placeholder={named?'Enter your password':'Enter your admin code'} aria-label={named?'Password':'Admin access code'} /></label>
          {named && <label className="admin-login-field">Authenticator or recovery code<input value={twoFactorCode} onChange={e=>setTwoFactorCode(e.target.value)} autoComplete="one-time-code" inputMode="text" placeholder="Leave blank unless you enabled 2FA"/></label>}
          {loginError && <p role="alert" className="staff-error">{loginError}</p>}
          <button className="primary full admin-login-submit" type="submit">Unlock</button>
          <p className="admin-login-foot">Private access for the Midpoint Hub team.</p>
        </form>
      </div>
    );
  }

  return (
    <div className="admin-shell">
      <nav className="admin-nav" aria-label="Admin sections">
        <div className="admin-nav-brand"><img src="/hub-assets/hub-logo-stacked.svg" alt="Midpoint Hub" width="75" height="65" /></div>
        {navigation.map((n) => {
          const Icon = n.icon;
          return (
            <button key={n.key} aria-label={n.label} title={n.label} className="admin-nav-item" aria-current={tab === n.key} onClick={() => setTab(n.key)}>
              <Icon size={17} />
              <span>{n.label}</span>{n.key==='loyalty'&&<LoyaltyApprovalBadge compact/>}

            </button>
          );
        })}
        <button className="admin-nav-item admin-nav-logout" onClick={logout}><LogOut size={17} /> <span>Log out</span></button>
      </nav>
      <div className="admin-main">
        <header className="staff-header">
          <div>
            <img className="brand-logo-admin-mobile" src="/hub-assets/hub-logo-stacked.svg" alt="Midpoint Hub" width="65" height="54" />
            <p className="eyebrow">{workspace==='operations'?'OPERATIONS · WORKSPACE':'FOND · WORKSPACE'}</p>
            <h1>{navigation.find((n) => n.key === tab)?.label}</h1>
          </div>
        </header>
        {tab === 'menu' && <MenuAdmin />}
        {tab === 'orders' && <>{canManageOrderIntake && <OrderIntakePanel/>}<OrdersAdmin/></>}
        {tab === 'notifications' && <NotificationHistoryPanel />}
        {tab === 'reports' && <ReportsDashboard />}
        {tab === 'loyalty' && <LoyaltyPanel canConfigure={role==='super-admin'}/>}
        {tab === 'customers' && <CustomersPanel/>}{tab === 'marketing' && <MarketingPanel/>}{tab === 'finance' && <FinancePanel/>}{tab === 'settings' && canConfigure && <SettingsPanel scope={workspace}/>}
      </div>
    </div>
  );
}

type ViewMode = 'list' | 'card' | 'compact';

function MenuAdmin() {
  const [items, setItems] = useState<Meal[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [newItem, setNewItem] = useState({ name: '', category: categories[0] as Category, price: '', description: '' });
  const [addError, setAddError] = useState('');
  const [view, setView] = useState<ViewMode>('list');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<Category | ''>('');
  const [availabilityFilter, setAvailabilityFilter] = useState<'' | 'available' | 'unavailable'>('');
  const [specialsOnly, setSpecialsOnly] = useState(false);

  const refresh = useCallback(async () => {
    const res = await fetch('/api/admin/menu', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    setItems(data.menu ?? []);
  }, []);

  useEffect(() => { refresh().finally(() => setLoading(false)); }, [refresh]);

  async function patch(id: string, body: Record<string, unknown>) {
    setSavingId(id);setAddError('');
    try{const res=await fetch(`/api/admin/menu/${id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const data=await res.json();if(!res.ok)throw new Error(data.message??'Could not save item.');await refresh();}catch(e){setAddError((e as Error).message);}finally{setSavingId(null);}
  }

  async function remove(id: string) {
    if (!confirm('Remove this item from the menu?')) return;
    try { const res=await fetch(`/api/admin/menu/${id}`, { method: 'DELETE' });if(!res.ok)throw new Error('Could not remove the item.');await refresh(); } catch(e){setAddError((e as Error).message);}
  }

  async function addItem() {
    setAddError('');
    const priceCents = Math.round(parseFloat(newItem.price) * 100);
    if (!newItem.name.trim() || !Number.isFinite(priceCents) || priceCents < 0) {
      setAddError('Enter a name and a valid price.');
      return;
    }
    const res = await fetch('/api/admin/menu', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: newItem.name, name: newItem.name, category: newItem.category, price: priceCents, description: newItem.description }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      setAddError(data?.message ?? 'Could not add that item.');
      return;
    }
    setNewItem({ name: '', category: categories[0], price: '', description: '' });
    setAdding(false);
    refresh();
  }

  if (loading) return <p className="staff-empty">Loading menu…</p>;

  const filtered = items.filter((m) => {
    if (search.trim() && !m.name.toLowerCase().includes(search.trim().toLowerCase())) return false;
    if (categoryFilter && m.category !== categoryFilter) return false;
    if (availabilityFilter === 'available' && m.available === false) return false;
    if (availabilityFilter === 'unavailable' && m.available !== false) return false;
    if (specialsOnly && !m.isSpecial) return false;
    return true;
  });
  const visibleCategories = categoryFilter ? [categoryFilter] : categories;

  return (
    <div>
      {addError && !adding && <p role="alert">{addError}</p>}
      <div className="admin-toolbar">
        <button className="primary" onClick={() => setAdding((v) => !v)}><Plus size={16} /> {adding ? 'Cancel' : 'Add item / special'}</button>
        <button className="quiet" onClick={refresh}><RefreshCw size={16} /> Refresh</button>
        <div className="admin-view-switch" role="tablist" aria-label="Menu view">
          <button role="tab" aria-selected={view === 'list'} onClick={() => setView('list')} aria-label="List view"><List size={16} /></button>
          <button role="tab" aria-selected={view === 'card'} onClick={() => setView('card')} aria-label="Card view"><Grid2x2 size={16} /></button>
          <button role="tab" aria-selected={view === 'compact'} onClick={() => setView('compact')} aria-label="Compact view"><Rows3 size={16} /></button>
        </div>
      </div>
      <p className="small">Switch an item to Sold out to remove it from ordering. Switch it back to Available when it is ready to sell again.</p>
      <div className="admin-filters">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search menu items…" />
        <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value as Category | '')}>
          <option value="">All categories</option>
          {categories.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select value={availabilityFilter} onChange={(e) => setAvailabilityFilter(e.target.value as '' | 'available' | 'unavailable')}>
          <option value="">All availability</option>
          <option value="available">Available only</option>
          <option value="unavailable">Sold out only</option>
        </select>
        <label className="field-check"><input type="checkbox" checked={specialsOnly} onChange={(e) => setSpecialsOnly(e.target.checked)} /> Specials only</label>
      </div>
      {adding && (
        <div className="admin-add-card">
          <label className="field">Name<input value={newItem.name} onChange={(e) => setNewItem((n) => ({ ...n, name: e.target.value }))} placeholder="e.g. Winter Toastie Special" /></label>
          <label className="field">Category<select value={newItem.category} onChange={(e) => setNewItem((n) => ({ ...n, category: e.target.value as Category }))}>{categories.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="field">Price (R)<input value={newItem.price} onChange={(e) => setNewItem((n) => ({ ...n, price: e.target.value }))} placeholder="65.00" inputMode="decimal" /></label>
          <label className="field">Description<input value={newItem.description} onChange={(e) => setNewItem((n) => ({ ...n, description: e.target.value }))} placeholder="Short description customers see" /></label>
          {addError && <p role="alert">{addError}</p>}
          <button className="primary" onClick={addItem}><Save size={16} /> Add to menu</button>
        </div>
      )}
      {filtered.length === 0 && <p className="staff-empty">No items match those filters.</p>}
      {visibleCategories.map((cat) => {
        const catItems = filtered.filter((m) => m.category === cat);
        if (!catItems.length) return null;
        return (
          <section key={cat} className="admin-category">
            <h2>{cat}</h2>
            <div className={`admin-item-list admin-item-list-${view}`}>
              {catItems.map((item) => (
                <MenuRow key={item.id} item={item} view={view} saving={savingId === item.id} onRefresh={refresh} onPatch={(body) => patch(item.id, body)} onRemove={() => remove(item.id)} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

const DIET_OPTIONS: Array<'vegan' | 'vegetarian' | 'gluten-free'> = ['vegan', 'vegetarian', 'gluten-free'];

function MenuRow({ item, view, saving, onPatch, onRemove, onRefresh }: { item: Meal; view: ViewMode; saving: boolean; onPatch: (body: Record<string, unknown>) => void; onRemove: () => void; onRefresh: () => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [price, setPrice] = useState((item.basePrice ?? item.price) / 100 + '');
  const [specialPrice, setSpecialPrice] = useState(item.isSpecial && item.basePrice ? (item.price / 100 + '') : '');
  const [specialLabel, setSpecialLabel] = useState(item.specialLabel ?? '');
  const [name, setName] = useState(item.name);
  const [description, setDescription] = useState(item.description);
  const [category, setCategory] = useState<Category>(item.category);
  const [symbol, setSymbol] = useState(item.symbol);
  const [diet, setDiet] = useState<string[]>(item.diet ?? []);
  const [newModName, setNewModName] = useState('');
  const [newModPrice, setNewModPrice] = useState('');
  const [newModGroup, setNewModGroup] = useState('');
  const [modBusy, setModBusy] = useState(false);
  const [modError, setModError] = useState('');
  const [prepMinutes,setPrepMinutes]=useState(String(item.prepMinutes??10));

  function toggleDiet(d: string) {
    const next = diet.includes(d) ? diet.filter((x) => x !== d) : [...diet, d];
    setDiet(next);
    onPatch({ diet: next });
  }

  async function addModifier() {
    setModError('');
    const priceCents = Math.round(Number(newModPrice.trim() || '0') * 100);
    if (!newModName.trim() || !Number.isFinite(priceCents)) { setModError('Enter a modifier name and valid price.'); return; }
    setModBusy(true);
    try {
      const res = await fetch(`/api/admin/menu/${item.id}/modifiers`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: newModName.trim(), price: priceCents, choiceGroup: newModGroup.trim() || undefined }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? 'Could not add that modifier.');
      setNewModName(''); setNewModPrice('');
      await onRefresh();
    } catch (error) { setModError(error instanceof Error ? error.message : 'Connection lost. Refresh the menu before trying again.'); }
    finally { setModBusy(false); }
  }

  async function removeModifier(modifierId: string) {
    setModError('');setModBusy(true);
    try {
      const res = await fetch(`/api/admin/menu/${item.id}/modifiers/${modifierId}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? 'Could not remove that modifier.');
      await onRefresh();
    } catch (error) { setModError(error instanceof Error ? error.message : 'Connection lost. Refresh the menu before trying again.'); }
    finally { setModBusy(false); }
  }

  return (
    <div className={`admin-row admin-row-${view}${item.available === false ? ' admin-row-off' : ''}`}>
      <div className="admin-row-main">
        <span className="admin-row-symbol">{item.symbol}</span>
        <div className="admin-row-name">
          <strong>{item.name}</strong>
          {view !== 'compact' && <span>{item.description}</span>}
        </div>
        <label className="admin-price">R<input value={price} onChange={(e) => setPrice(e.target.value)} onBlur={() => onPatch({ price: Math.round(parseFloat(price || '0') * 100) })} inputMode="decimal" /></label>
        <button type="button" role="switch" aria-checked={item.available !== false} aria-label={`Availability for ${item.name}`} className={`availability-toggle ${item.available === false ? 'is-sold-out' : 'is-available'}`} disabled={saving} onClick={() => onPatch({available:item.available === false})}><span className="availability-track" aria-hidden="true"><span/></span>{saving?'Saving…':item.available === false?'Sold out':'Available'}</button>
        <button className="icon-button" aria-label={editing ? 'Close edit' : `Edit ${item.name}`} onClick={() => setEditing((v) => !v)}><Pencil size={16} /></button>
        <button className="icon-button" aria-label={`Remove ${item.name}`} onClick={onRemove}><Trash2 size={16} /></button>
      </div>
      {editing && (
        <div className="admin-row-edit">
          <label className="field">Name<input value={name} onChange={(e) => setName(e.target.value)} onBlur={() => onPatch({ name })} /></label>
          <label className="field">Description<input value={description} onChange={(e) => setDescription(e.target.value)} onBlur={() => onPatch({ description })} /></label>
          <label className="field">Category<select value={category} onChange={(e) => { const v = e.target.value as Category; setCategory(v); onPatch({ category: v }); }}>{categories.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="field">Symbol/emoji<input value={symbol} onChange={(e) => setSymbol(e.target.value)} onBlur={() => onPatch({ symbol })} style={{ maxWidth: 80 }} /></label>
          <label className="field">Estimated preparation (minutes)<input type="number" min="1" max="240" value={prepMinutes} onChange={e=>setPrepMinutes(e.target.value)} onBlur={()=>onPatch({prepMinutes:Number(prepMinutes)})}/></label>
          <div className="field-check-row">
            {DIET_OPTIONS.map((d) => (
              <label className="field-check" key={d}><input type="checkbox" checked={diet.includes(d)} onChange={() => toggleDiet(d)} /> {d}</label>
            ))}
          </div>
          <div className="admin-modifiers">
            <h4>Options, sauces &amp; extras</h4><p className="small">Use 0 for included options. Leave the group blank for optional extras that can be combined. Use the same group name for choices where the customer must select exactly one (for example, Kota relish). Saved options appear on customer and staff menus immediately.</p>
            {(item.modifiers ?? []).length === 0 && <p className="small">No modifiers yet — e.g. &ldquo;Extra cheese&rdquo; at +R15 or &ldquo;No onion&rdquo; at R0.</p>}
            {(item.modifiers ?? []).map((mod: Modifier) => (
              <div className="admin-modifier-row" key={mod.id}>
                <span>{mod.name}{mod.choiceGroup && <small> · {mod.choiceGroup} · choose one</small>}</span>
                <span>{mod.price > 0 ? '+' : ''}{money(mod.price)}</span>
                <button className="icon-button" aria-label={`Remove ${mod.name}`} disabled={modBusy} onClick={() => removeModifier(mod.id)}><Minus size={14} /></button>
              </div>
            ))}
            <div className="admin-modifier-add">
              <input aria-label="Option name" maxLength={60} value={newModName} onChange={(e) => setNewModName(e.target.value)} placeholder="e.g. Extra cheese" />
              <input aria-label="Option price (Rand)" value={newModPrice} onChange={(e) => setNewModPrice(e.target.value)} placeholder="15.00 (or -15.00, or 0)" inputMode="decimal" style={{ maxWidth: 130 }} />
              <input aria-label="Required choice group (optional)" maxLength={60} list={`${item.id}-modifier-groups`} value={newModGroup} onChange={e=>setNewModGroup(e.target.value)} placeholder="Group name (optional)"/>
              <datalist id={`${item.id}-modifier-groups`}>{[...new Set(item.modifiers?.map(mod=>mod.choiceGroup).filter(Boolean))].map(group=><option key={group} value={group}/>)}</datalist>
              <button className="quiet" aria-label="Add modifier" disabled={modBusy||saving} onClick={addModifier}><Plus size={14} /> Add</button>
            </div>
            {modError && <p role="alert">{modError}</p>}
          </div>
        </div>
      )}
      <div className="admin-row-special">
        <label className="field-check"><input type="checkbox" checked={!!item.isSpecial} onChange={(e) => onPatch({ isSpecial: e.target.checked, specialPrice: e.target.checked ? Math.round(parseFloat(specialPrice || price) * 100) : null })} /> <Sparkles size={13} /> Special</label>
        {item.isSpecial && <>
          <label className="admin-price small">Special price R<input value={specialPrice} onChange={(e) => setSpecialPrice(e.target.value)} onBlur={() => onPatch({ specialPrice: Math.round(parseFloat(specialPrice || '0') * 100) })} inputMode="decimal" /></label>
          <input className="admin-special-label" value={specialLabel} onChange={(e) => setSpecialLabel(e.target.value)} onBlur={() => onPatch({ specialLabel: specialLabel || null })} placeholder="Badge text, e.g. 'This week only'" />
        </>}
      </div>
      {saving && <span className="admin-saving">Saving…</span>}
    </div>
  );
}

function OrdersAdmin() {
  const [history,setHistory]=useState<Record<string,{to_status:string;actor:string;created_at:string}[]>>({});
  const [historyError,setHistoryError]=useState('');
  async function loadHistory(id:string){try{const r=await fetch('/api/admin/manage/history?id='+id);if(!r.ok)throw new Error('Could not load history.');setHistory(h=>({...h,[id]:[]}));const d=await r.json();setHistory(h=>({...h,[id]:d.events}));}catch(e){setHistoryError((e as Error).message);}}

  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [status, setStatus] = useState('');
  const [fulfillment, setFulfillment] = useState('');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (fulfillment) params.set('fulfillment', fulfillment);
    if (query) params.set('q', query);
    const res = await fetch(`/api/admin/orders?${params.toString()}`, { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    setOrders(data.orders ?? []);
  }, [status, fulfillment, query]);

  useEffect(() => { setLoading(true); refresh().finally(() => setLoading(false)); }, [refresh]);

  return (
    <div>
      <div className="admin-toolbar">
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          <option value="received">Received</option>
          <option value="accepted">Accepted</option>
          <option value="preparing">Preparing</option>
          <option value="ready">Ready</option>
          <option value="out_for_delivery">Out for delivery</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <select value={fulfillment} onChange={(e) => setFulfillment(e.target.value)}>
          <option value="">All fulfilment types</option>
          <option value="collection">Collection only</option>
          <option value="delivery">Delivery only</option><option value="dine_in">Dine in only</option>
        </select>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search order number, name, mobile or location" />
        <button className="quiet" onClick={refresh}><RefreshCw size={16} /> Refresh</button>
      </div>
      {loading ? <p className="staff-empty">Loading orders…</p> : orders.length === 0 ? <p className="staff-empty">No orders match.</p> : (
        <div className="admin-orders-table">
          {historyError&&<p role="alert">{historyError}</p>}
          {orders.map((o) => (
            <div className="admin-order-row" key={o.id}>
              <span className="staff-ref">{o.displayReference}</span>
              <strong>{o.customerName}</strong>
              <span>{o.fulfillment === 'delivery' ? `Delivery · ${formatCollectionTime(o.collectionTime)} · ${o.building ?? ''}` : `${o.fulfillment==='dine_in'?'Dine in · ':''}${o.collectionTime}`}</span>
              <span className={`admin-status admin-status-${o.status}`}>{o.status.replaceAll('_',' ')}</span>
              <strong>{money(o.totalCents)}</strong>
              <span className="admin-order-time">{new Date(o.createdAt).toLocaleString('en-ZA')}</span>
              <details className="admin-order-details" onToggle={e=>{if(e.currentTarget.open&&!history[o.id])void loadHistory(o.id);}}><summary>Order details &amp; history</summary><p>{o.contactNumber} {o.company} {o.note}</p>{o.lines.map((l,i)=><p key={i}>{l.quantity} × {l.name??l.id}{l.modifiers?.length?' · '+l.modifiers.map(m=>m.name).join(', '):''}</p>)}{history[o.id]?.map((e,i)=><p key={i}>{e.to_status} · {e.actor} · {new Date(e.created_at).toLocaleString()}</p>)}</details>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

