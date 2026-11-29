import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import {
    getAuth,
    signInWithEmailAndPassword,
    createUserWithEmailAndPassword,
    signOut
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

// Configuración web de Firebase
const firebaseConfig = {
    apiKey: "AIzaSyCRdPUMD1oKb-MM3kvfTP-zQAmqfvSYc8A",
    authDomain: "turismap-2026.firebaseapp.com",
    projectId: "turismap-2026",
    storageBucket: "turismap-2026.firebasestorage.app",
    messagingSenderId: "768764285403",
    appId: "1:768764285403:web:8a0c95f0422b12796317fe",
    measurementId: "G-Y09R5HXPR5"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

// Elementos del DOM
const loginForm = document.getElementById("loginForm");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const errorMsg = document.getElementById("errorMsg");

const registerForm = document.getElementById("registerForm");
const regNombre = document.getElementById("regNombre");
const regEmail = document.getElementById("regEmail");
const regTelefono = document.getElementById("regTelefono");
const regPassword = document.getElementById("regPassword");
const regPasswordConfirm = document.getElementById("regPasswordConfirm");

const CLAVES_SESION = ["token", "userTipo", "userName", "userCorreo", "userTelefono"];

function limpiarSesionLocal() {
    CLAVES_SESION.forEach((clave) => localStorage.removeItem(clave));
}

// ==========================================================
// 1. CONTROLADOR DE LOGIN (ADMIN Y CLIENTE)
// ==========================================================
if (loginForm) {
    loginForm.addEventListener("submit", async function (event) {
        event.preventDefault();

        const submitBtn = document.getElementById("btnLoginSubmit") || loginForm.querySelector('button[type="submit"]');
        const textoOriginalBtn = submitBtn ? submitBtn.textContent : "Ingresar al Panel";
        const email = emailInput ? emailInput.value.trim() : "";
        const password = passwordInput ? passwordInput.value : "";

        if (!email || !password) {
            mostrarError("Introduce tu correo y contraseña.");
            return;
        }

        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = "Verificando credenciales...";
        }

        ocultarError();

        try {
            limpiarSesionLocal();

            const userCredential = await signInWithEmailAndPassword(auth, email, password);
            const firebaseIdToken = await userCredential.user.getIdToken();

            const response = await fetch("/api/auth/login", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Accept": "application/json"
                },
                body: JSON.stringify({ token: firebaseIdToken })
            });

            const responseText = await response.text();
            let data = {};

            if (responseText) {
                try {
                    data = JSON.parse(responseText);
                } catch {
                    data = { message: responseText };
                }
            }

            if (!response.ok) {
                const message = typeof data.message === "string"
                    ? data.message
                    : typeof data === "string"
                        ? data
                        : `Error del servidor (código ${response.status}).`;

                throw new Error(message);
            }

            if (!data.token || typeof data.tipo !== "string" || typeof data.redirectUrl !== "string") {
                throw new Error("El servidor devolvió una respuesta incompleta.");
            }

            const rol = data.tipo.trim().toLowerCase();

            if (rol === "viajero") {
                try {
                    await signOut(auth);
                } catch (signOutError) {
                    console.error("Error cerrando sesión en Firebase:", signOutError);
                }

                mostrarError(
                    "El acceso web está reservado para cuentas ADMIN y CLIENTE. Las cuentas VIAJERO usan la app móvil.",
                    true
                );
                return;
            }

            localStorage.setItem("token", data.token);
            localStorage.setItem("userTipo", rol);
            localStorage.setItem("userName", data.nombre || "");
            localStorage.setItem("userCorreo", data.correo || "");
            localStorage.setItem("userTelefono", data.telefono || "");

            const returnToPlanes = new URLSearchParams(window.location.search).get("returnTo") === "planes";
            window.location.assign(returnToPlanes ? "/#negocios" : data.redirectUrl);

        } catch (error) {
            console.error("🔴 [TurisMap] Error durante el login:", error);

            limpiarSesionLocal();

            try {
                await signOut(auth);
            } catch (signOutError) {
                console.error("Error cerrando sesión en Firebase:", signOutError);
            }

            mostrarError(obtenerMensajeError(error));

        } finally {
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = textoOriginalBtn;
            }
        }
    });
}

// ==========================================================
// 2. CONTROLADOR DE REGISTRO
// ==========================================================
if (registerForm) {
    registerForm.addEventListener("submit", async function (event) {
        event.preventDefault();

        const submitBtn = document.getElementById("btnRegisterSubmit") || registerForm.querySelector('button[type="submit"]');
        const textoOriginalBtn = submitBtn ? submitBtn.textContent : "Crear Cuenta";
        const nombre = regNombre.value.trim();
        const email = regEmail.value.trim();
        const telefono = regTelefono.value.trim();
        const password = regPassword.value;
        const confirmPassword = regPasswordConfirm.value;
        ocultarError();

        if (!nombre || !email || !telefono) {
            mostrarError("Completa todos los campos obligatorios.");
            return;
        }

        if (password !== confirmPassword) {
            mostrarError("Las contraseñas no coinciden.");
            return;
        }

        if (password.length < 6) {
            mostrarError("La contraseña debe tener mínimo 6 caracteres.");
            return;
        }

        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = "Registrando usuario...";
        }

        let cuentaFirebaseCreada = false;
        try {
            const userCredential = await createUserWithEmailAndPassword(auth, email, password);
            cuentaFirebaseCreada = true;

            const response = await fetch("/api/auth/registro", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Accept": "application/json"
                },
                body: JSON.stringify({
                    token: await userCredential.user.getIdToken(),
                    nombre: nombre,
                    telefono: telefono
                })
            });

            if (!response.ok) {
                const errorBackend = await response.text();
                throw new Error(errorBackend || "No se pudo registrar en Firestore.");
            }

            await signOut(auth);
            limpiarSesionLocal();
            emailInput.value = email;
            regPassword.value = "";
            regPasswordConfirm.value = "";
            cambiarPestaña("login");
            alert("Cuenta creada. Inicia sesión para continuar.");

        } catch (error) {
            console.error("🔴 [TurisMap] Error en registro:", error);
            if (cuentaFirebaseCreada) {
                try {
                    await signOut(auth);
                } catch (signOutError) {
                    console.error("Error cerrando la sesión temporal de Firebase:", signOutError);
                }
            }
            mostrarError(obtenerMensajeError(error));
        } finally {
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = textoOriginalBtn;
            }
        }
    });
}

// ==========================================================
// UTILIDADES DE INTERFAZ Y ERRORES
// ==========================================================
function mostrarError(mensaje, incluirEnlaceApp = false) {
    if (!errorMsg) {
        alert(mensaje);
        return;
    }

    errorMsg.replaceChildren(document.createTextNode(`❌ ${mensaje}`));

    if (incluirEnlaceApp) {
        const espacio = document.createTextNode(" ");
        const enlace = document.createElement("a");
        enlace.href = "/google-play";
        enlace.textContent = "Ir a descarga de la app →";
        enlace.style.color = "#00D166";
        enlace.style.fontWeight = "800";
        enlace.style.textDecoration = "underline";
        enlace.style.marginLeft = "4px";
        errorMsg.append(espacio, enlace);
    }

    errorMsg.style.display = "block";
}

function ocultarError() {
    if (errorMsg) {
        errorMsg.replaceChildren();
        errorMsg.style.display = "none";
    }
}

function obtenerMensajeError(error) {
    const codigo = error?.code;

    switch (codigo) {
        case "auth/invalid-credential":
        case "auth/wrong-password":
        case "auth/user-not-found":
            return "Correo o contraseña incorrectos.";
        case "auth/email-already-in-use":
            return "Este correo ya está registrado en Firebase.";
        case "auth/invalid-email":
            return "El formato del correo electrónico no es válido.";
        case "auth/too-many-requests":
            return "Demasiados intentos fallidos. Inténtalo más tarde.";
        case "auth/network-request-failed":
            return "No se pudo conectar con Firebase. Comprueba tu conexión a Internet.";
        case "auth/user-disabled":
            return "Esta cuenta de usuario ha sido inhabilitada.";
        default:
            return error?.message || "No se pudo completar la operación. Inténtalo nuevamente.";
    }
}

window.cambiarPestaña = function(pestaña) {
    const fLogin = document.getElementById("loginForm");
    const fRegister = document.getElementById("registerForm");
    const tabLogin = document.getElementById("tab-login");
    const tabRegister = document.getElementById("tab-register");

    ocultarError();

    if (pestaña === "register") {
        fLogin.style.display = "none";
        fRegister.style.display = "flex";
        tabLogin.classList.remove("active");
        tabRegister.classList.add("active");
    } else {
        fRegister.style.display = "none";
        fLogin.style.display = "flex";
        tabRegister.classList.remove("active");
        tabLogin.classList.add("active");
    }
};