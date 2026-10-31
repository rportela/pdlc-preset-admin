import { Link, useParams } from 'react-router';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Skeleton } from '../components/ui/skeleton';
import { useGetItemQuery } from '../api';

export function ItemDetailPage() {
  const { id = '' } = useParams();
  const result = useGetItemQuery({ id });
  if (result.isLoading) return <section className="page-section narrow-section"><Skeleton className="h-9 w-56" /><Skeleton className="h-40 w-full" /></section>;
  if (result.isError || !result.data) return <section className="page-section narrow-section"><h1>Item não encontrado</h1><Alert variant="destructive"><AlertDescription>Não foi possível encontrar este item.</AlertDescription></Alert><Button asChild variant="outline"><Link to="/items">Voltar para itens</Link></Button></section>;
  return (
    <section className="page-section narrow-section">
      <div className="page-heading"><div><p className="eyebrow">Detalhe do item</p><h1>{result.data.name}</h1></div></div>
      <article className="content-card detail-card">
        <dl><div><dt>Nome</dt><dd>{result.data.name}</dd></div><div><dt>Descrição</dt><dd>{result.data.description || 'Sem descrição'}</dd></div><div><dt>Criado em</dt><dd>{new Date(result.data.createdAt).toLocaleString('pt-BR')}</dd></div></dl>
        <Button asChild variant="outline"><Link to="/items">Voltar para itens</Link></Button>
      </article>
    </section>
  );
}
