import { I18N, getLanguage } from '../data/i18n.js';
import { CartStore, escapeHtml, sanitizeItem } from './cart.js';
import { OrderStore, validateVietnamPhone } from './order.js';
import {
    getCurrentUser,
    registerUser,
    loginUser,
    logoutUser,
    resolveSafeNextUrl,
    isValidEmail
} from './auth.js';
import { PRODUCTS } from '../data/products.js';

function t(key) {
    const lang = getLanguage();
    return (I18N[lang] && I18N[lang][key]) || (I18N.en && I18N.en[key]) || key;
}

function formatDisplayDate(isoStr) {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return String(isoStr);
    const lang = getLanguage();
    try {
        return d.toLocaleDateString(lang === 'vi' ? 'vi-VN' : 'en-GB', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        });
    } catch {
        return d.toISOString().slice(0, 10);
    }
}

function setBannerError(boxEl, textEl, errorCode) {
    if (!boxEl || !textEl) return;
    if (!errorCode) {
        boxEl.style.display = 'none';
        boxEl.removeAttribute('data-error-code');
        textEl.textContent = '';
        return;
    }
    boxEl.setAttribute('data-error-code', errorCode);
    textEl.textContent = t(errorCode);
    boxEl.style.display = 'flex';
}

function refreshVisibleBannerError(boxId, textId) {
    const boxEl = document.getElementById(boxId);
    const textEl = document.getElementById(textId);
    if (!boxEl || !textEl) return;
    const code = boxEl.getAttribute('data-error-code');
    if (code && boxEl.style.display !== 'none') {
        textEl.textContent = t(code);
    }
}

function clearFieldErrors(formEl, boxEl, textEl) {
    if (formEl) {
        formEl.querySelectorAll('.form-req-wrap.has-error').forEach(w => w.classList.remove('has-error'));
    }
    setBannerError(boxEl, textEl, '');
}

function markFieldError(inputEl) {
    const wrap = inputEl?.closest('.form-req-wrap');
    if (wrap) wrap.classList.add('has-error');
}

function attachClearOnInput(inputEl, formEl, boxEl, textEl) {
    if (!inputEl) return;
    inputEl.addEventListener('input', () => {
        const wrap = inputEl.closest('.form-req-wrap');
        if (wrap) wrap.classList.remove('has-error');
        if (boxEl && boxEl.style.display !== 'none') {
            setBannerError(boxEl, textEl, '');
        }
    });
}

/**
 * Injects and updates both the header account icon button (>=420px) and the
 * mobile drawer account link (<420px) from a single source of truth.
 */
export function injectHeaderAccountUI() {
    const user = getCurrentUser();
    const targetHref = user ? '/account' : '/login';
    const iconTitleKey = user ? 'header_account_profile' : 'header_account_login';

    const actionGroup = document.querySelector('.header-action-group');
    if (actionGroup) {
        let btn = document.getElementById('btnHeaderAccount');
        if (!btn) {
            btn = document.createElement('a');
            btn.id = 'btnHeaderAccount';
            btn.className = 'header-action-btn poeme-account-btn';
            btn.innerHTML = '<i class="fa-solid fa-user"></i>';
            actionGroup.appendChild(btn);
        }
        btn.setAttribute('href', targetHref);
        btn.setAttribute('data-i18n-title', iconTitleKey);
        btn.setAttribute('data-i18n-aria', iconTitleKey);
        btn.setAttribute('title', t(iconTitleKey));
        btn.setAttribute('aria-label', t(iconTitleKey));
        btn.classList.toggle('is-logged-in', Boolean(user));
    }

    const navList = document.querySelector('#primary-menu .navigation');
    if (navList) {
        let navItem = document.getElementById('navMobileAccountItem');
        if (!navItem) {
            navItem = document.createElement('li');
            navItem.id = 'navMobileAccountItem';
            navItem.className = 'ega-menu__item poeme-nav-account-item';
            navItem.innerHTML = '<a class="ega-menu__link" id="navMobileAccountLink"><span data-i18n="nav_account"></span></a>';
            navList.appendChild(navItem);
        }
        const navLink = document.getElementById('navMobileAccountLink');
        if (navLink) {
            navLink.setAttribute('href', targetHref);
            const span = navLink.querySelector('span[data-i18n]');
            if (span) {
                span.textContent = t('nav_account');
            }
        }
    }
}

function syncAuthDocumentTitle() {
    if (typeof document === 'undefined') return;
    if (document.getElementById('loginForm')) {
        document.title = t('login_page_title');
    } else if (document.getElementById('registerForm')) {
        document.title = t('register_page_title');
    } else if (document.getElementById('accountPage')) {
        document.title = t('account_page_title');
    }
}

export function initLoginPage() {
    const form = document.getElementById('loginForm');
    if (!form) return;
    syncAuthDocumentTitle();

    const params = new URLSearchParams(window.location.search);
    const nextUrl = resolveSafeNextUrl(params.get('next'), window.location.origin);

    if (getCurrentUser()) {
        window.location.replace(nextUrl);
        return;
    }

    const emailInput = document.getElementById('loginEmail');
    const passInput = document.getElementById('loginPassword');
    const errorBox = document.getElementById('loginFormError');
    const errorText = document.getElementById('loginFormErrorText');
    const submitBtn = document.getElementById('btnLoginSubmit');

    attachClearOnInput(emailInput, form, errorBox, errorText);
    attachClearOnInput(passInput, form, errorBox, errorText);

    let isSubmitting = false;
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (isSubmitting) return;

        clearFieldErrors(form, errorBox, errorText);
        const emailVal = emailInput ? emailInput.value.trim() : '';
        const passVal = passInput ? passInput.value : '';

        let firstInvalid = null;
        if (!emailVal) {
            markFieldError(emailInput);
            firstInvalid = emailInput;
        }
        if (!passVal) {
            markFieldError(passInput);
            if (!firstInvalid) firstInvalid = passInput;
        }
        if (firstInvalid) {
            setBannerError(errorBox, errorText, 'auth_err_required');
            firstInvalid.focus();
            return;
        }

        isSubmitting = true;
        if (submitBtn) submitBtn.disabled = true;

        try {
            const result = await loginUser({ email: emailVal, password: passVal });
            if (!result.ok) {
                if (result.errorCode === 'auth_err_invalid_credentials') {
                    markFieldError(emailInput);
                    markFieldError(passInput);
                }
                setBannerError(errorBox, errorText, result.errorCode);
                return;
            }
            injectHeaderAccountUI();
            window.location.replace(nextUrl);
        } finally {
            isSubmitting = false;
            if (submitBtn) submitBtn.disabled = false;
        }
    });
}

export function initRegisterPage() {
    const form = document.getElementById('registerForm');
    if (!form) return;
    syncAuthDocumentTitle();

    if (getCurrentUser()) {
        window.location.replace('/account');
        return;
    }

    const nameInput = document.getElementById('regFullName');
    const emailInput = document.getElementById('regEmail');
    const phoneInput = document.getElementById('regPhone');
    const passInput = document.getElementById('regPassword');
    const confirmInput = document.getElementById('regConfirmPassword');
    const errorBox = document.getElementById('registerFormError');
    const errorText = document.getElementById('registerFormErrorText');
    const submitBtn = document.getElementById('btnRegisterSubmit');

    if (phoneInput) {
        phoneInput.addEventListener('input', (e) => {
            e.target.value = e.target.value.replace(/\D/g, '').slice(0, 10);
        });
    }

    [nameInput, emailInput, phoneInput, passInput, confirmInput].forEach(el => {
        attachClearOnInput(el, form, errorBox, errorText);
    });

    let isSubmitting = false;
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (isSubmitting) return;

        clearFieldErrors(form, errorBox, errorText);
        const fullName = nameInput ? nameInput.value.trim() : '';
        const email = emailInput ? emailInput.value.trim() : '';
        const phone = phoneInput ? phoneInput.value.trim() : '';
        const password = passInput ? passInput.value : '';
        const confirmPassword = confirmInput ? confirmInput.value : '';

        const fieldChecks = [
            { el: nameInput, valid: Boolean(fullName), code: 'auth_err_required' },
            { el: emailInput, valid: Boolean(email) && isValidEmail(email), code: !email ? 'auth_err_required' : 'auth_err_invalid_email' },
            { el: phoneInput, valid: Boolean(phone) && validateVietnamPhone(phone), code: !phone ? 'auth_err_required' : 'auth_err_invalid_phone' },
            { el: passInput, valid: password.length >= 8 && password.length <= 128, code: !password ? 'auth_err_required' : 'auth_err_password_len' },
            { el: confirmInput, valid: Boolean(confirmPassword) && confirmPassword === password, code: !confirmPassword ? 'auth_err_required' : 'auth_err_password_mismatch' }
        ];

        let firstInvalid = null;
        let firstErrorCode = '';
        for (const item of fieldChecks) {
            if (!item.valid) {
                markFieldError(item.el);
                if (!firstInvalid) {
                    firstInvalid = item.el;
                    firstErrorCode = item.code;
                }
            }
        }

        if (firstInvalid) {
            setBannerError(errorBox, errorText, firstErrorCode);
            firstInvalid.focus();
            return;
        }

        isSubmitting = true;
        if (submitBtn) submitBtn.disabled = true;

        try {
            const result = await registerUser({ fullName, email, phone, password, confirmPassword });
            if (!result.ok) {
                if (result.fieldErrors?.email) markFieldError(emailInput);
                if (result.fieldErrors?.phone) markFieldError(phoneInput);
                if (result.fieldErrors?.password) markFieldError(passInput);
                if (result.fieldErrors?.confirmPassword) markFieldError(confirmInput);
                setBannerError(errorBox, errorText, result.errorCode);
                return;
            }
            injectHeaderAccountUI();
            window.location.replace('/account');
        } finally {
            isSubmitting = false;
            if (submitBtn) submitBtn.disabled = false;
        }
    });
}

export function renderAccountPage() {
    const accountPage = document.getElementById('accountPage');
    if (!accountPage) return;

    const user = getCurrentUser();
    if (!user) {
        window.location.replace('/login?next=' + encodeURIComponent('/account'));
        return;
    }

    const nameEl = document.getElementById('accFullName');
    const emailEl = document.getElementById('accEmail');
    const phoneEl = document.getElementById('accPhone');
    const createdEl = document.getElementById('accCreatedAt');

    if (nameEl) nameEl.textContent = user.fullName || '';
    if (emailEl) emailEl.textContent = user.email || '';
    if (phoneEl) phoneEl.textContent = user.phone || '';
    if (createdEl) createdEl.textContent = formatDisplayDate(user.createdAt);

    const ordersList = document.getElementById('accOrdersList');
    const ordersEmpty = document.getElementById('accOrdersEmpty');
    if (!ordersList || !ordersEmpty) return;

    const orders = OrderStore.forUser(user.id);
    if (orders.length === 0) {
        ordersList.innerHTML = '';
        ordersList.style.display = 'none';
        ordersEmpty.style.display = 'block';
        return;
    }

    ordersList.style.display = 'flex';
    ordersEmpty.style.display = 'none';

    const lang = getLanguage();
    const orderLabel = t('account_order_code');
    const dateLabel = t('account_order_date');
    const totalLabel = t('account_order_total');
    const qtyLabel = t('account_order_qty');

    ordersList.innerHTML = orders.map(order => {
        const safeId = escapeHtml(order.id || '');
        const safeDate = escapeHtml(formatDisplayDate(order.createdAt));
        const safeTotal = escapeHtml(CartStore.formatVND(order.totalAmount || 0));
        const itemsHtml = (Array.isArray(order.items) ? order.items : []).map(rawItem => {
            const item = sanitizeItem(rawItem, PRODUCTS) || rawItem;
            const localizedName = (I18N[lang] && I18N[lang][item.id]) ? I18N[lang][item.id] : (item.title || item.id || '');
            const safeTitle = escapeHtml(localizedName);
            const safeVariant = escapeHtml(item.variant || '');
            const safeQty = escapeHtml(String(item.qty || 1));
            const unitPrice = escapeHtml(CartStore.formatVND(item.price || 0));
            const variantPart = safeVariant ? ` <span class="account-order-variant">(${safeVariant})</span>` : '';
            return `
                <li class="account-order-item">
                    <span class="account-order-item-name">${safeTitle}${variantPart}</span>
                    <span class="account-order-item-meta">${escapeHtml(qtyLabel)}: ${safeQty} &times; ${unitPrice}</span>
                </li>
            `;
        }).join('');

        return `
            <article class="account-order-card">
                <div class="account-order-head">
                    <div class="account-order-id"><strong>${escapeHtml(orderLabel)} ${safeId}</strong></div>
                    <div class="account-order-date">${escapeHtml(dateLabel)}: ${safeDate}</div>
                </div>
                <ul class="account-order-items">${itemsHtml}</ul>
                <div class="account-order-foot">
                    <span>${escapeHtml(totalLabel)}</span>
                    <strong>${safeTotal}</strong>
                </div>
            </article>
        `;
    }).join('');
}

export function initAccountPage() {
    const accountPage = document.getElementById('accountPage');
    if (!accountPage) return;
    syncAuthDocumentTitle();

    if (!getCurrentUser()) {
        window.location.replace('/login?next=' + encodeURIComponent('/account'));
        return;
    }

    renderAccountPage();

    const btnLogout = document.getElementById('btnLogout');
    if (btnLogout) {
        btnLogout.addEventListener('click', () => {
            logoutUser();
            injectHeaderAccountUI();
            window.location.replace('/login');
        });
    }
}

export function refreshAuthLanguageUI() {
    injectHeaderAccountUI();
    syncAuthDocumentTitle();
    refreshVisibleBannerError('loginFormError', 'loginFormErrorText');
    refreshVisibleBannerError('registerFormError', 'registerFormErrorText');
    if (document.getElementById('accountPage')) {
        renderAccountPage();
    }
}
