import {parseCep, parseCepAddress, type CepAddress} from '@/lib/shipping';
import {hitLimit} from '@/lib/server/rate-limit';
import {requireCustomer, RequestError, requestError, jsonPrivate} from '@/lib/server/customer-access';

const TIMEOUT_MS = 5000;

/** Pergunta a um serviço; qualquer falha vira null para tentar o próximo. */
async function lookup(url: string, headers: Record<string, string> = {}): Promise<CepAddress | null> {
  try {
    const response = await fetch(url, {cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS), headers: {Accept: 'application/json', ...headers}});
    return response.ok ? parseCepAddress(await response.json()) : null;
  } catch { return null; }
}

/**
 * Endereço pelo CEP, para preencher a entrega. Primeiro a Frenet (quando o token está configurado), depois o ViaCEP.
 * Resposta: {status:'ok',address} | {status:'not_found'}.
 */
export async function GET(request: Request) {
  try {
    const session = await requireCustomer(request);
    if (await hitLimit('cep:' + session.user.id, 600) > 40) throw new RequestError('Muitas consultas em pouco tempo. Preencha o endereço à mão.', 429);
    const cep = parseCep(new URL(request.url).searchParams.get('cep') ?? '');
    if (!cep) throw new RequestError('O CEP tem 8 números.', 400);
    const token = process.env.FRENET_TOKEN?.trim();
    const address = (token ? await lookup(`https://api.frenet.com.br/CEP/Address/${cep}`, {token}) : null)
      ?? await lookup(`https://viacep.com.br/ws/${cep}/json/`);
    return jsonPrivate(address ? {status: 'ok', address} : {status: 'not_found'});
  } catch (error) { return requestError(error); }
}
