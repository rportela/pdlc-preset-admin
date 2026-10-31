import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Textarea } from '../components/ui/textarea';
import { useCreateItemMutation } from '../api';

export function NewItemPage() {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [message, setMessage] = useState('');
  const [createItem, state] = useCreateItemMutation();

  async function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) { setMessage('Informe o nome'); return; }
    if ([...trimmed].length > 120) { setMessage('Nome muito longo'); return; }
    setMessage('');
    try {
      const item = await createItem({ itemCreate: { name: trimmed, description: description || null } }).unwrap();
      navigate(`/items/${item.id}`);
    } catch {
      setMessage('Não foi possível criar o item. Verifique os dados e tente novamente.');
    }
  }

  return (
    <section className="page-section narrow-section" aria-labelledby="new-item-title">
      <div className="page-heading"><div><p className="eyebrow">Catálogo</p><h1 id="new-item-title">Novo item</h1><p className="page-description">Adicione um item ao workspace.</p></div></div>
      <form className="content-card item-form" onSubmit={submit} noValidate>
        {message && <Alert variant="destructive"><AlertDescription>{message}</AlertDescription></Alert>}
        <div className="field-group"><label htmlFor="item-name">Nome</label><Input id="item-name" name="name" value={name} maxLength={130} onChange={(event) => setName(event.target.value)} autoComplete="off" /></div>
        <div className="field-group"><label htmlFor="item-description">Descrição</label><Textarea id="item-description" name="description" value={description} maxLength={1000} onChange={(event) => setDescription(event.target.value)} /></div>
        <div className="form-actions"><Button type="submit" disabled={state.isLoading}>{state.isLoading ? 'Criando...' : 'Criar'}</Button></div>
      </form>
    </section>
  );
}
