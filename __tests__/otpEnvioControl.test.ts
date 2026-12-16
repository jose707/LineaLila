const mockDatos = new Map<string, string>();
jest.mock('../src/services/storage', () => ({ AlmacenamientoAuxiliar: {
  obtenerElemento: (clave: string) => mockDatos.get(clave) ?? null,
  establecerElemento: (clave: string, valor: string) => mockDatos.set(clave, valor)
} }));
let control: typeof import('../src/services/otpEnvioControl');
beforeEach(() => {
  jest.resetModules(); jest.useFakeTimers(); mockDatos.clear();
  jest.setSystemTime(new Date('2026-12-15T12:00:00Z'));
  control = require('../src/services/otpEnvioControl');
});
afterEach(() => jest.useRealTimers());
test('conserva sesenta segundos de espera aunque se cambie de número o se recargue', () => {
  control.iniciarEnvioOtp();
  control.finalizarEnvioOtp();
  expect(() => control.iniciarEnvioOtp()).toThrow('Espera');
  jest.advanceTimersByTime(15000);
  jest.resetModules();
  const recargado = require('../src/services/otpEnvioControl');
  expect(recargado.obtenerEstadoEnvioOtp().segundosRestantes).toBe(45);
  jest.advanceTimersByTime(45000);
  expect(() => recargado.iniciarEnvioOtp()).not.toThrow();
});
test('impide duplicar solicitudes mientras Firebase procesa el envío', () => {
  control.iniciarEnvioOtp();
  jest.advanceTimersByTime(61000);
  expect(() => control.iniciarEnvioOtp()).toThrow('Ya se está solicitando');
});
test.each([{ code: 'auth/too-many-requests' }, { message: '[ Error code:39 ]' }])(
  'detiene reenvíos cuando Firebase bloquea: %o', error => {
    control.iniciarEnvioOtp(); control.finalizarEnvioOtp(error); control.finalizarEnvioOtp();
    jest.advanceTimersByTime(3600000);
    expect(control.obtenerEstadoEnvioOtp().bloqueado).toBe(true);
    expect(() => control.iniciarEnvioOtp()).toThrow('Intenta más tarde');
});
