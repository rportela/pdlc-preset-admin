import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Alert, AlertDescription, AlertTitle } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Skeleton } from '../components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table';
import { useListItemsQuery } from '../api';

export function ItemsPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const fail = params.get('fail') ?? undefined;
  const [draft, setDraft] = useState(q);
  const result = useListItemsQuery({ q: q || undefined, page: 1, pageSize: 20, fail });

  useEffect(() => setDraft(q), [q]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const next = new URLSearchParams(params);
    if (draft.trim()) next.set('q', draft.trim());
    else next.delete('q');
    setParams(next);
  }

  return (
    <section className="page-section" aria-labelledby="items-title">
      <div className="page-heading">
        <div><p className="eyebrow">Catálogo</p><h1 id="items-title">Itens</h1><p className="page-description">Gerencie os itens do seu workspace.</p></div>
        <Button asChild><Link to="/items/new">Novo item</Link></Button>
      </div>
      <div className="content-card">
        <form className="toolbar" role="search" onSubmit={submit}>
          <Input type="search" aria-label="Buscar" placeholder="Buscar itens..." value={draft} onChange={(event) => setDraft(event.target.value)} />
        </form>
        {result.isLoading ? (
          <div className="loading-list" aria-label="Carregando itens"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>
        ) : result.isError ? (
          <Alert variant="destructive" className="error-alert"><AlertTitle>Não foi possível carregar os itens</AlertTitle><AlertDescription>Tente atualizar a página novamente.</AlertDescription></Alert>
        ) : result.data?.items.length ? (
          <Table>
            <TableHeader><TableRow><TableHead>Nome</TableHead><TableHead>Criado em</TableHead></TableRow></TableHeader>
            <TableBody>
              {result.data.items.map((item) => <TableRow key={item.id}>
                <TableCell><Link className="item-link" to={`/items/${item.id}`}>{item.name}</Link></TableCell>
                <TableCell className="date-cell">{new Date(item.createdAt).toLocaleDateString('pt-BR')}</TableCell>
              </TableRow>)}
            </TableBody>
          </Table>
        ) : <p className="empty-state">Nenhum item encontrado</p>}
      </div>
    </section>
  );
}
