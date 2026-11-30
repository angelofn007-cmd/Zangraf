export function loginDestination(value:unknown):string {
 if(value==='admin')return '/admin';
 if(value==='pedido'||value==='pagamento')return '/pagamento';
 if(typeof value!=='string')return '/minha-conta';
 if(['/minha-conta','/revisar-pedido','/pagamento','/carrinho','/admin','/diagramador'].includes(value))return value;
 // Áreas da conta (ex.: /minha-conta/pedidos): só letras, números e hífens, sem consulta nem âncora.
 if(/^\/minha-conta(?:\/[a-z0-9-]{1,40}){1,2}$/i.test(value))return value;
 if(/^\/diagramador\?(?:(?:item|projeto)=[a-f0-9-]{36})(?:&(?:item|projeto)=[a-f0-9-]{36})?$/i.test(value))return value;
 return '/minha-conta';
}
