import { AlmacenamientoAuxiliar } from './storage';

const CLAVE_ESPERA = 'otp_reenviar_en';
let pendiente = false;
let bloqueado = false;
export function obtenerEstadoEnvioOtp() {
  const plazo = Number(AlmacenamientoAuxiliar.obtenerElemento(CLAVE_ESPERA)) || 0;
  return { pendiente, bloqueado, segundosRestantes: Math.max(0, Math.ceil((plazo - Date.now()) / 1000)) };
}
export function registrarEsperaOtp() {
  AlmacenamientoAuxiliar.establecerElemento(CLAVE_ESPERA, String(Date.now() + 60000));
}
export function iniciarEnvioOtp() {
  const estado = obtenerEstadoEnvioOtp();
  if (bloqueado) throw new Error('No podemos enviar otro código por ahora. Intenta más tarde.');
  if (pendiente) throw new Error('Ya se está solicitando un código. Espera el resultado.');
  if (estado.segundosRestantes > 0) throw new Error('Espera antes de solicitar otro código.');
  pendiente = true;
  registrarEsperaOtp();
}
export function finalizarEnvioOtp(error?: { code?: string; message?: string }) {
  pendiente = false;
  if (error?.code === 'auth/too-many-requests' || /error\s*code\s*:?\s*39\b/i.test(error?.message ?? '')) bloqueado = true;
}
