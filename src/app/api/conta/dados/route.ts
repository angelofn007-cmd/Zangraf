import {requireCustomer, RequestError, requestError, jsonPrivate, readBody} from '@/lib/server/customer-access';
import {deleteAccount, exportPersonalData} from '@/lib/server/personal-data';

/** Baixa os dados da conta em JSON. */
export async function GET(request: Request) {
  try {
    const session = await requireCustomer(request);
    return new Response(JSON.stringify(await exportPersonalData(session.user.id), null, 2), {headers: {
      'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': 'attachment; filename="meus-dados-zangraf.json"', 'Cache-Control': 'private, no-store'}});
  } catch (error) { return requestError(error); }
}
/** Exclui a conta; a pessoa digita o próprio e-mail para confirmar. */
export async function DELETE(request: Request) {
  try {
    const session = await requireCustomer(request);
    const body = await readBody(request);
    if (typeof body.email !== 'string' || body.email.trim().toLowerCase() !== session.user.email.toLowerCase()) throw new RequestError('Digite o e-mail da sua conta para confirmar.', 400);
    return jsonPrivate(await deleteAccount(session.user.id));
  } catch (error) { return requestError(error); }
}
