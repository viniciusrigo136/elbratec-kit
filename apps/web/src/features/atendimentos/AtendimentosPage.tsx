import { Headset } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { EmptyState } from '@/components/ui/EmptyState';

/**
 * Rota real /atendimentos. As tabelas de conversas e a integração WhatsApp chegam na Fase 3;
 * até lá a página mostra o estado vazio verdadeiro (nada é simulado como ativo).
 */
export function AtendimentosPage() {
  return (
    <div className="px-4 py-6 lg:px-8">
      <EmptyState
        icon={Headset}
        title="Nenhuma conversa por aqui ainda"
        action={
          <Link
            to="/integracoes"
            className="text-sm font-semibold text-brand underline-offset-4 hover:underline"
          >
            Ver status das integrações
          </Link>
        }
      >
        <p>
          As conversas do WhatsApp e do portal aparecem aqui assim que o número da Elbratec for
          conectado em Integrações. A conexão é feita na Fase 3 do projeto.
        </p>
      </EmptyState>
    </div>
  );
}
