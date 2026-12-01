'use client';
import {setProjectOwner} from '@/lib/layout-projects';

/**
 * Informa aos álbuns salvos no navegador qual conta está usando o site.
 * Roda durante a renderização (antes dos efeitos das páginas), então listar e abrir álbuns já
 * enxergam a conta certa. Muda sozinho ao entrar ou sair (o layout é renderizado de novo).
 */
export function ProjectOwner({ownerId}: {ownerId: string | null}) {
  setProjectOwner(ownerId);
  return null;
}
