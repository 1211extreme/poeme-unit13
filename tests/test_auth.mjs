import assert from 'node:assert/strict';
import fs from 'node:fs';
import { I18N } from '../assets/js/data/i18n.js';

// Mock browser globals & localStorage before loading modules
const mockStorage = {};
let readThrows = false;
let writeThrows = false;

global.window = {
    location: { origin: 'http://127.0.0.1:4173' },
    dispatchEvent: () => {}
};
global.document = {
    querySelectorAll: () => [],
    querySelector: () => null,
    getElementById: () => null
};
global.localStorage = {
    getItem: (k) => {
        if (readThrows) throw new Error('SecurityError: Access Denied');
        return Object.prototype.hasOwnProperty.call(mockStorage, k) ? mockStorage[k] : null;
    },
    setItem: (k, v) => {
        if (writeThrows) throw new Error('QuotaExceededError');
        mockStorage[k] = String(v);
    },
    removeItem: (k) => {
        if (writeThrows) throw new Error('SecurityError');
        delete mockStorage[k];
    }
};

const {
    AUTH_USERS_KEY,
    AUTH_SESSION_KEY,
    PBKDF2_ITERATIONS,
    SALT_BYTE_LENGTH,
    registerUser,
    loginUser,
    logoutUser,
    getCurrentUser,
    resolveSafeNextUrl
} = await import('../assets/js/modules/auth.js');
const { CartStore } = await import('../assets/js/modules/cart.js');
const { OrderStore } = await import('../assets/js/modules/order.js');

const results = [];

async function runTest(name, fn) {
    try {
        await fn();
        results.push({ name, passed: true });
    } catch (err) {
        results.push({ name, passed: false, error: err.message });
        process.exitCode = 1;
    }
}

function resetStorage() {
    readThrows = false;
    writeThrows = false;
    for (const k of Object.keys(mockStorage)) delete mockStorage[k];
}

await runTest('Register succeeds, normalizes email, auto-logs in, hashes password with PBKDF2-SHA256 (>=100k)', async () => {
    resetStorage();
    const rawPass = 'PoemeSecret123!';
    const res = await registerUser({
        fullName: '  Nguyen Minh Chau  ',
        email: '  Chau.Nguyen@Example.COM ',
        phone: '0912345678',
        password: rawPass,
        confirmPassword: rawPass
    });
    assert.equal(res.ok, true);
    assert.equal(res.user.email, 'chau.nguyen@example.com');
    assert.equal(res.user.fullName, 'Nguyen Minh Chau');
    assert.equal(res.user.password, undefined);
    assert.equal(res.user.passwordHash, undefined);

    assert.equal(PBKDF2_ITERATIONS >= 100000, true);
    const storedUsers = JSON.parse(mockStorage[AUTH_USERS_KEY]);
    const storedSession = JSON.parse(mockStorage[AUTH_SESSION_KEY]);
    assert.equal(storedUsers.length, 1);
    assert.equal(storedUsers[0].salt.length, SALT_BYTE_LENGTH * 2);
    assert.equal(storedUsers[0].passwordHash.length, 64);
    assert.equal(storedSession.userId, storedUsers[0].id);

    // Ensure plaintext password does not exist anywhere in storage
    const allStorageText = JSON.stringify(mockStorage);
    assert.equal(allStorageText.includes(rawPass), false);
    assert.equal(getCurrentUser().email, 'chau.nguyen@example.com');
});

await runTest('Rejects duplicate email case-insensitively', async () => {
    const res = await registerUser({
        fullName: 'Another User',
        email: 'CHAU.NGUYEN@example.com',
        phone: '0987654321',
        password: 'AnotherPassword1!',
        confirmPassword: 'AnotherPassword1!'
    });
    assert.equal(res.ok, false);
    assert.equal(res.errorCode, 'auth_err_email_exists');
});

await runTest('Rejects wrong password and unknown email with the exact same generic error', async () => {
    logoutUser();
    const wrongPass = await loginUser({ email: 'chau.nguyen@example.com', password: 'WrongPassword99' });
    const unknownEmail = await loginUser({ email: 'nobody@example.com', password: 'PoemeSecret123!' });
    assert.equal(wrongPass.ok, false);
    assert.equal(unknownEmail.ok, false);
    assert.equal(wrongPass.errorCode, 'auth_err_invalid_credentials');
    assert.equal(unknownEmail.errorCode, 'auth_err_invalid_credentials');
    assert.equal(getCurrentUser(), null);
});

await runTest('Login succeeds with valid password and logout preserves cart, language, and users', async () => {
    mockStorage.poeme_lang = 'vi';
    CartStore.save([{ id: 'DreamyFloral', title: 'Dreamy Floral', price: 350000, qty: 2 }]);

    const loginRes = await loginUser({ email: '  CHAU.NGUYEN@example.com ', password: 'PoemeSecret123!' });
    assert.equal(loginRes.ok, true);
    assert.equal(getCurrentUser().email, 'chau.nguyen@example.com');

    logoutUser();
    assert.equal(getCurrentUser(), null);
    assert.equal(mockStorage[AUTH_SESSION_KEY], undefined);
    assert.equal(JSON.parse(mockStorage[AUTH_USERS_KEY]).length, 1);
    assert.equal(mockStorage.poeme_lang, 'vi');
    assert.equal(CartStore.get().length, 1);
    assert.equal(CartStore.get()[0].qty, 2);
});

await runTest('OrderStore isolates orders per userId while keeping guest checkout intact', async () => {
    const loginRes = await loginUser({ email: 'chau.nguyen@example.com', password: 'PoemeSecret123!' });
    assert.equal(loginRes.ok, true);
    const userId = loginRes.user.id;

    OrderStore.create({ userId, customerName: 'Chau', totalAmount: 350000, items: [] });
    OrderStore.create({ userId: null, customerName: 'Guest', totalAmount: 180000, items: [] });
    OrderStore.create({ userId: undefined, customerName: 'GuestUndef', totalAmount: 90000, items: [] });
    OrderStore.create({ userId: 'USR-OTHER', customerName: 'Other', totalAmount: 200000, items: [] });

    const myOrders = OrderStore.forUser(userId);
    assert.equal(myOrders.length, 1);
    assert.equal(myOrders[0].customerName, 'Chau');
    const allOrders = OrderStore.all();
    assert.equal(allOrders.length, 4);
    assert.equal(allOrders.find(o => o.customerName === 'GuestUndef').userId, null);
});

await runTest('Handles blocked, full, or corrupted localStorage gracefully without crashing', async () => {
    mockStorage[AUTH_USERS_KEY] = '{corrupted json';
    const corruptedLogin = await loginUser({ email: 'chau.nguyen@example.com', password: 'PoemeSecret123!' });
    assert.equal(corruptedLogin.ok, false);
    assert.equal(corruptedLogin.errorCode, 'auth_err_storage');

    const corruptedRegister = await registerUser({
        fullName: 'Test User',
        email: 'new@example.com',
        phone: '0912345678',
        password: 'Password123',
        confirmPassword: 'Password123'
    });
    assert.equal(corruptedRegister.ok, false);
    assert.equal(corruptedRegister.errorCode, 'auth_err_storage');
    assert.equal(getCurrentUser(), null);

    resetStorage();
    writeThrows = true;
    const quotaRegister = await registerUser({
        fullName: 'Test User',
        email: 'quota@example.com',
        phone: '0912345678',
        password: 'Password123',
        confirmPassword: 'Password123'
    });
    assert.equal(quotaRegister.ok, false);
    assert.equal(quotaRegister.errorCode, 'auth_err_storage');

    readThrows = true;
    assert.equal(getCurrentUser(), null);
    resetStorage();
});

await runTest('resolveSafeNextUrl ignores open-redirect vectors (//evil.com, /\\evil.com, https://evil.com)', async () => {
    const origin = 'https://www.poemefake.id.vn';
    const fallback = 'https://www.poemefake.id.vn/account';
    assert.equal(resolveSafeNextUrl('//evil.com', origin), fallback);
    assert.equal(resolveSafeNextUrl('/\\evil.com', origin), fallback);
    assert.equal(resolveSafeNextUrl('https://evil.com', origin), fallback);
    assert.equal(resolveSafeNextUrl('https://evil.com/account', origin), fallback);
    assert.equal(resolveSafeNextUrl('javascript:alert(1)', origin), fallback);
    assert.equal(resolveSafeNextUrl('/login', origin), fallback);
    assert.equal(resolveSafeNextUrl('/register?foo=1', origin), fallback);
    assert.equal(resolveSafeNextUrl('/checkout?buy_now=1', origin), 'https://www.poemefake.id.vn/checkout?buy_now=1');
    assert.equal(resolveSafeNextUrl('/account', origin), fallback);
});

await runTest('All auth/account HTML i18n attributes and error codes exist in both EN and VI', async () => {
    const authPages = ['pages/login.html', 'pages/register.html', 'pages/account.html'];
    const keys = new Set([
        'nav_account',
        'header_account_login',
        'header_account_profile',
        'login_page_title',
        'register_page_title',
        'account_page_title',
        'auth_err_required',
        'auth_err_invalid_email',
        'auth_err_invalid_phone',
        'auth_err_password_len',
        'auth_err_password_mismatch',
        'auth_err_email_exists',
        'auth_err_invalid_credentials',
        'auth_err_storage',
        'auth_err_crypto'
    ]);
    for (const file of authPages) {
        const html = fs.readFileSync(file, 'utf8');
        for (const m of html.matchAll(/data-i18n(?:-(?:ph|title|aria))?=["']([^"']+)["']/g)) {
            keys.add(m[1]);
        }
    }
    const missingEn = [];
    const missingVi = [];
    for (const k of keys) {
        if (!I18N.en[k]) missingEn.push(k);
        if (!I18N.vi[k]) missingVi.push(k);
    }
    assert.deepEqual(missingEn, []);
    assert.deepEqual(missingVi, []);
});

console.log(JSON.stringify({ total: results.length, passed: results.filter(r => r.passed).length, results }, null, 2));
