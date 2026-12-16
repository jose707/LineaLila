// src/services/autenticacion.servicio.ts
import api from "./api.cliente";
import { AlmacenamientoAuxiliar } from './storage';
import {
  IngresarSolicitud,
  IngresarRespuesta,
  RegistrarseSolicitud,
  RegistrarseRespuesta } from
'../types/api';
import { Usuario } from "../types/modelos";
import {
  obtenerFcmToken,
  solicitudNotificacionPermiso } from
"./firebase.servicio";

const autenticacionServicio = {
  // Login
  ingresar: async (credenciales: IngresarSolicitud): Promise<IngresarRespuesta> => {
    // Llamar al backend real
    const respuesta = await api.post<IngresarRespuesta>('/autenticacion/iniciar-sesion', credenciales);

    // Guardar tokens
    AlmacenamientoAuxiliar.establecerElemento('authToken', respuesta.token);
    AlmacenamientoAuxiliar.establecerElemento('user', JSON.stringify(respuesta.user));

    return respuesta;
  },

  // Signup
  registrarse: async (datos: RegistrarseSolicitud): Promise<RegistrarseRespuesta> => {
    // Llamar al backend real para registrar usuario
    const respuesta = await api.post<RegistrarseRespuesta>('/autenticacion/registro', datos);

    // Guardar tokens y usuario
    AlmacenamientoAuxiliar.establecerElemento('authToken', respuesta.token);
    AlmacenamientoAuxiliar.establecerElemento('user', JSON.stringify(respuesta.user));

    return respuesta;
  },

  // Logout
  salir: async (): Promise<void> => {
    try {
      // Intentar llamar a API solo si no es un token mock
      const token = AlmacenamientoAuxiliar.obtenerElemento('authToken');
      if (token && !token.startsWith('mock_token_')) {
        await api.post('/autenticacion/cerrar-sesion');
      }
    } catch {
      // No fallar si la API no responde
      console.log('Logout API call skipped or failed, clearing local data');
    } finally {
      // Siempre limpiar tokens locales
      AlmacenamientoAuxiliar.quitarElemento('authToken');
      AlmacenamientoAuxiliar.quitarElemento('refreshToken');
      AlmacenamientoAuxiliar.quitarElemento('user');
    }
  },

  // Refresh Token
  renovarToken: async (): Promise<string> => {
    // El backend espera el token en Authorization header
    const respuesta = await api.post<{token: string;}>('/autenticacion/renovar');

    AlmacenamientoAuxiliar.establecerElemento('authToken', respuesta.token);
    return respuesta.token;
  },

  // Register FCM Token
  registrarTokenFCM: async (): Promise<void> => {
    try {
      const concedido = await solicitudNotificacionPermiso();
      if (!concedido) return;

      const token = await obtenerFcmToken();
      if (!token) return;

      await autenticacionServicio.registrarValorTokenFCM(token);
    } catch (error: any) {
      console.error('[FCM] Error registering token:', error.message);
    }
  },

  registrarValorTokenFCM: async (token: string): Promise<void> => {
    if (!token) return;
    await api.post('/notificaciones/registrar-token', { token });
    console.log('[FCM] Token registered with backend via API client');
  },

  // Get Current User from Local Storage
  obtenerUsuarioActual: async (): Promise<Usuario | null> => {
    try {
      const usuarioJson = AlmacenamientoAuxiliar.obtenerElemento('user');
      return usuarioJson ? JSON.parse(usuarioJson) : null;
    } catch {
      return null;
    }
  },

  // Fetch Current User from Server (refreshes data)
  consultarUsuarioActual: async ({ propagarError = false } = {}): Promise<Usuario | null> => {
    const tokenConsultado = AlmacenamientoAuxiliar.obtenerElemento('authToken');
    try {
      console.log(
        '[fetchCurrentUser] Obteniendo datos actualizados del servidor...'
      );
      const respuesta = await api.obtener<{user: Usuario;}>('/autenticacion/sesion');
      if (AlmacenamientoAuxiliar.obtenerElemento('authToken') !== tokenConsultado) return null;
      if (respuesta && respuesta.user) {
        AlmacenamientoAuxiliar.establecerElemento('user', JSON.stringify(respuesta.user));
        return respuesta.user;
      }
      return null;
    } catch (error: any) {
      console.error(
        '[fetchCurrentUser] Error:',
        error?.response?.data || error.message
      );
      if (propagarError) throw error;
      return null;
    }
  },

  // Forgot Password
  recuperarContrasena: async (correo: string): Promise<void> => {
    await api.post('/autenticacion/recuperar-contrasena', { email: correo });
  },

  // Reset Password
  restablecerContrasena: async (token: string, nuevoContrasena: string): Promise<void> => {
    await api.post('/autenticacion/restablecer-contrasena', { token, newPassword: nuevoContrasena });
  },

  // Verify Email
  verificarCorreo: async (token: string): Promise<void> => {
    await api.post('/autenticacion/verificar-correo', { token });
  },

  // Acceso y registro con Google
  verificarCelular: (usuarioId: string, idToken: string) =>
    api.post<{ telefono: string; telefonoVerificado: boolean }>(`/usuarios/${usuarioId}/verificar-telefono`, { idToken }),

  ingresarConGoogle: (idToken: string) =>
    api.post<{ token: string; user: Usuario }>('/autenticacion/google', { idToken }),

  // Change user mode (passenger or driver)
  cambiarModo: async (modo: 'pasajero' | 'conductor'): Promise<Usuario> => {
    try {
      const usuarioStr = AlmacenamientoAuxiliar.obtenerElemento('user');
      if (!usuarioStr) {
        throw new Error('No user found in storage');
      }

      const usuario = JSON.parse(usuarioStr) as Usuario;
      const usuarioId = usuario.id;

      console.log(`ðŸ”„ Cambiando modo a: ${modo}`);

      const respuesta = await api.put<any>(`/usuarios/${usuarioId}/modo-actual`, {
        modoActual: modo
      });

      console.log('âœ… Respuesta cambio de modo:', respuesta);

      if (respuesta.user) {
        // Update user in storage with new mode
        AlmacenamientoAuxiliar.establecerElemento('user', JSON.stringify(respuesta.user));
      }

      return respuesta.user;
    } catch (error: any) {
      if (error?.status === 403) {
        const mensaje = error?.data?.error || 'No tienes permisos para ser conductor';
        const suspendido = modo === 'conductor' &&
          (error?.data?.code === 'CONDUCTOR_SUSPENDIDO' || mensaje === 'Tu permiso para conducir está suspendido.');
        throw Object.assign(new Error(mensaje), { code: suspendido ? 'CONDUCTOR_SUSPENDIDO' : undefined });
      }

      throw new Error(
        error?.data?.error || error?.message || `Error al cambiar el modo a ${modo}`
      );
    }
  }
};export { autenticacionServicio };
