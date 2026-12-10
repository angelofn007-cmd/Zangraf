'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BookImage, Package, ShieldCheck, UserRound } from 'lucide-react';

/** Cada aba tem uma cor da faixa HP. */
const sections = [
  { href: '/minha-conta/projetos', label: 'Meus álbuns', icon: BookImage, color: 'var(--zg-blue)' },
  { href: '/minha-conta/pedidos', label: 'Pedidos', icon: Package, color: 'var(--zg-magenta)' },
  { href: '/minha-conta/dados', label: 'Meus dados', icon: UserRound, color: 'var(--zg-green)' },
  { href: '/minha-conta/privacidade', label: 'Privacidade', icon: ShieldCheck, color: 'var(--zg-blue)' },
];

export function AccountNavigation() {
  const pathname = usePathname();
  // O cadastro completo fica dentro de "Meus dados".
  // Páginas dentro de uma aba (o pagamento de um pedido, por exemplo) acendem a aba de cima.
  const current = pathname === '/minha-conta/certificado' ? '/minha-conta/dados' : sections.find(section => pathname.startsWith(section.href + '/'))?.href ?? pathname;
  const active = Math.max(0, sections.findIndex(section => current === section.href));
  return <nav className="ca-tabs" aria-label="Área do cliente" style={{ ['--active' as string]: active, ['--tab-color' as string]: sections[active].color }}>
    <span className="ca-tabs-pill" aria-hidden="true" />
    {sections.map(({ href, label, icon: Icon }, index) => <Link key={href} href={href} aria-current={index === active && current === href ? 'page' : undefined}>
      <Icon size={18} strokeWidth={1.8} aria-hidden="true" /><span>{label}</span>
    </Link>)}
  </nav>;
}
