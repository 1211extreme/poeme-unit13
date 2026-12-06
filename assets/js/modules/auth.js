import { validateVietnamPhone } from './order.js';

export const AUTH_USERS_KEY = 'poeme_users';
export const AUTH_SESSION_KEY = 'poeme_session';
export const PBKDF2_ITERATIONS = 100000;
export const SALT_BYTE_LENGTH = 16;

function getStorage() {
    if (typeof localStorage === 'undefined') {
        return null;
    }
    return localStorage;
}

function readStorageJson(key, expectedType, fallbackValue) {
    const storage = getStorage();
    if (!storage) {
        return { ok: false, errorCode: 'auth_err_storage', value: fallbackValue };
    }
    try {
        const raw = storage.getItem(key);
        if (raw === null || raw === '') {
            return { ok: true, value: fallbackValue };
        }
        const parsed = JSON.parse(raw);
        if (expectedType === 'array' && !Array.isArray(parsed)) {
            return { ok: false, errorCode: 'auth_err_storage', value: fallbackValue };
        }
        if (expectedType === 'object' && (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))) {
            return { ok: false, errorCode: 'auth_err_storage', value: fallbackValue };
        }
        return { ok: true, value: parsed };
    } catch {
        return { ok: false, errorCode: 'auth_err_storage', value: fallbackValue };
    }
}

function writeStorageJson(key, value) {
    const storage = getStorage();
    if (!storage) {
        return { ok: false, errorCode: 'auth_err_storage' };
    }
    try {
        storage.setItem(key, JSON.stringify(value));
        return { ok: true };
    } catch {
        return { ok: false, errorCode: 'auth_err_storage' };
    }
}

export function normalizeEmail(email) {
    return String(email || '').trim().toLowerCase();
}

export function isValidEmail(email) {
    const normalized = normalizeEmail(email);
    if (!normalized || normalized.length > 120) return false;
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized);
}

function bytesToHex(bytes) {
    return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex) {
    if (typeof hex !== 'string' || hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
        return null;
    }
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < bytes.length; i++) {
        bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    }
    return bytes;
}

function constantTimeEqual(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
        return false;
    }
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
        diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }
    return diff === 0;
}

function getWebCrypto() {
    const cryptoObj = globalThis.crypto;
    if (!cryptoObj || !cryptoObj.subtle || typeof cryptoObj.getRandomValues !== 'function') {
        return null;
    }
    return cryptoObj;
}

/**
 * Hash a password with PBKDF2-SHA256 using Web Crypto (minimum 100,000 iterations).
 */
export async function hashPassword(password, saltBytes = null) {
    const cryptoObj = getWebCrypto();
    if (!cryptoObj) {
        throw new Error('WEB_CRYPTO_UNAVAILABLE');
    }
    const salt = saltBytes || cryptoObj.getRandomValues(new Uint8Array(SALT_BYTE_LENGTH));
    const encodedPassword = new TextEncoder().encode(String(password));
    const keyMaterial = await cryptoObj.subtle.importKey(
        'raw',
        encodedPassword,
        'PBKDF2',
        false,
        ['deriveBits']
    );
    const derivedBits = await cryptoObj.subtle.deriveBits(
        {
            name: 'PBKDF2',
            salt,
            iterations: PBKDF2_ITERATIONS,
            hash: 'SHA-256'
        },
        keyMaterial,
        256
    );
    return {
        salt: bytesToHex(salt),
        passwordHash: bytesToHex(new Uint8Array(derivedBits))
    };
}

export async function verifyPassword(password, saltHex, expectedHashHex) {
    const saltBytes = hexToBytes(saltHex);
    if (!saltBytes || typeof expectedHashHex !== 'string' || !expectedHashHex) {
        return false;
    }
    const { passwordHash } = await hashPassword(password, saltBytes);
    return constantTimeEqual(passwordHash, expectedHashHex);
}

function toPublicUser(user) {
    if (!user || typeof user !== 'object') return null;
    return {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        createdAt: user.createdAt
    };
}

function generateUserId(cryptoObj) {
    const bytes = cryptoObj.getRandomValues(new Uint8Array(8));
    return 'USR-' + bytesToHex(bytes).toUpperCase();
}

export function getSession() {
    const res = readStorageJson(AUTH_SESSION_KEY, 'object', null);
    if (!res.ok || !res.value || typeof res.value.userId !== 'string' || !res.value.userId) {
        return null;
    }
    return res.value;
}

export function getCurrentUser() {
    const session = getSession();
    if (!session) return null;
    const usersRes = readStorageJson(AUTH_USERS_KEY, 'array', []);
    if (!usersRes.ok) return null;
    const user = usersRes.value.find(u => u && u.id === session.userId);
    return toPublicUser(user);
}

export async function registerUser({ fullName, email, phone, password, confirmPassword } = {}) {
    const cleanName = String(fullName || '').trim().slice(0, 80);
    const normalizedEmail = normalizeEmail(email);
    const cleanPhone = String(phone || '').trim().replace(/\D/g, '');
    const rawPassword = typeof password === 'string' ? password : '';
    const rawConfirm = typeof confirmPassword === 'string' ? confirmPassword : '';

    const fieldErrors = {};
    if (!cleanName) fieldErrors.fullName = 'auth_err_required';
    if (!normalizedEmail || !isValidEmail(normalizedEmail)) fieldErrors.email = 'auth_err_invalid_email';
    if (!cleanPhone || !validateVietnamPhone(cleanPhone)) fieldErrors.phone = 'auth_err_invalid_phone';
    if (rawPassword.length < 8 || rawPassword.length > 128) fieldErrors.password = 'auth_err_password_len';
    if (rawConfirm !== rawPassword || !rawConfirm) fieldErrors.confirmPassword = 'auth_err_password_mismatch';

    if (Object.keys(fieldErrors).length > 0) {
        const firstCode = Object.values(fieldErrors)[0];
        return { ok: false, errorCode: firstCode, fieldErrors };
    }

    const cryptoObj = getWebCrypto();
    if (!cryptoObj) {
        return { ok: false, errorCode: 'auth_err_crypto', fieldErrors: {} };
    }

    const usersRes = readStorageJson(AUTH_USERS_KEY, 'array', []);
    if (!usersRes.ok) {
        return { ok: false, errorCode: 'auth_err_storage', fieldErrors: {} };
    }

    const existing = usersRes.value.find(u => u && normalizeEmail(u.email) === normalizedEmail);
    if (existing) {
        return {
            ok: false,
            errorCode: 'auth_err_email_exists',
            fieldErrors: { email: 'auth_err_email_exists' }
        };
    }

    let derived;
    try {
        derived = await hashPassword(rawPassword);
    } catch {
        return { ok: false, errorCode: 'auth_err_crypto', fieldErrors: {} };
    }

    const now = new Date().toISOString();
    const newUser = {
        id: generateUserId(cryptoObj),
        fullName: cleanName,
        email: normalizedEmail,
        phone: cleanPhone,
        salt: derived.salt,
        passwordHash: derived.passwordHash,
        createdAt: now
    };

    const previousUsers = usersRes.value.slice();
    const updatedUsers = [...previousUsers, newUser];
    const writeUsers = writeStorageJson(AUTH_USERS_KEY, updatedUsers);
    if (!writeUsers.ok) {
        return { ok: false, errorCode: 'auth_err_storage', fieldErrors: {} };
    }

    const session = { userId: newUser.id, createdAt: now };
    const writeSession = writeStorageJson(AUTH_SESSION_KEY, session);
    if (!writeSession.ok) {
        writeStorageJson(AUTH_USERS_KEY, previousUsers);
        return { ok: false, errorCode: 'auth_err_storage', fieldErrors: {} };
    }

    return {
        ok: true,
        user: toPublicUser(newUser),
        session
    };
}

export async function loginUser({ email, password } = {}) {
    const normalizedEmail = normalizeEmail(email);
    const rawPassword = typeof password === 'string' ? password : '';

    const fieldErrors = {};
    if (!normalizedEmail) fieldErrors.email = 'auth_err_required';
    if (!rawPassword) fieldErrors.password = 'auth_err_required';
    if (Object.keys(fieldErrors).length > 0) {
        return { ok: false, errorCode: 'auth_err_required', fieldErrors };
    }

    const cryptoObj = getWebCrypto();
    if (!cryptoObj) {
        return { ok: false, errorCode: 'auth_err_crypto', fieldErrors: {} };
    }

    const usersRes = readStorageJson(AUTH_USERS_KEY, 'array', []);
    if (!usersRes.ok) {
        return { ok: false, errorCode: 'auth_err_storage', fieldErrors: {} };
    }

    const user = usersRes.value.find(u => u && normalizeEmail(u.email) === normalizedEmail);
    if (!user) {
        return { ok: false, errorCode: 'auth_err_invalid_credentials', fieldErrors: {} };
    }

    let valid = false;
    try {
        valid = await verifyPassword(rawPassword, user.salt, user.passwordHash);
    } catch {
        return { ok: false, errorCode: 'auth_err_crypto', fieldErrors: {} };
    }

    if (!valid) {
        return { ok: false, errorCode: 'auth_err_invalid_credentials', fieldErrors: {} };
    }

    const session = { userId: user.id, createdAt: new Date().toISOString() };
    const writeSession = writeStorageJson(AUTH_SESSION_KEY, session);
    if (!writeSession.ok) {
        return { ok: false, errorCode: 'auth_err_storage', fieldErrors: {} };
    }

    return {
        ok: true,
        user: toPublicUser(user),
        session
    };
}

export function logoutUser() {
    const storage = getStorage();
    if (!storage) return false;
    try {
        storage.removeItem(AUTH_SESSION_KEY);
        return true;
    } catch {
        return false;
    }
}

/**
 * Resolve redirect target safely: parse with new URL(next, origin) and accept only same-origin http(s) URLs.
 */
export function resolveSafeNextUrl(nextParam, origin = null) {
    const baseOrigin = origin || (typeof window !== 'undefined' && window.location ? window.location.origin : 'http://localhost');
    const fallback = new URL('/account', baseOrigin).href;
    if (typeof nextParam !== 'string') return fallback;
    const trimmed = nextParam.trim();
    if (!trimmed || /[\x00-\x1f]/.test(trimmed)) return fallback;
    if (trimmed.startsWith('//') || trimmed.startsWith('/\\') || trimmed.startsWith('\\')) {
        return fallback;
    }
    try {
        const baseUrl = new URL(baseOrigin);
        const target = new URL(trimmed, baseUrl);
        if ((target.protocol !== 'http:' && target.protocol !== 'https:') || target.origin !== baseUrl.origin) {
            return fallback;
        }
        const cleanPath = target.pathname.replace(/\/+$/, '') || '/';
        if (cleanPath === '/login' || cleanPath === '/register' || cleanPath === '/pages/login' || cleanPath === '/pages/register' || cleanPath === '/pages/login.html' || cleanPath === '/pages/register.html') {
            return fallback;
        }
        return target.href;
    } catch {
        return fallback;
    }
}
