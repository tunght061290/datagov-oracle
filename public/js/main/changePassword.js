/* Change Password Dialog Controller (2026-11-25c: centered modal, Esc/backdrop close, inline validation) */
function openChangePasswordForm() {
    var modal = document.getElementById('changePasswordModal');
    if (!modal) return;
    modal.style.display = 'flex';
    var msg = document.getElementById('changePasswordMessage');
    if (msg) { msg.textContent = ''; msg.className = 'dg-cp-msg'; msg.removeAttribute('style'); }
    setTimeout(function () {
        var inp = document.getElementById('oldPassword');
        if (inp) inp.focus();
    }, 40);
    if (!modal.__dgBound) {
        modal.__dgBound = true;
        modal.addEventListener('mousedown', function (e) {
            if (e.target === modal) closeChangePasswordForm();
        });
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && modal.style.display === 'flex') closeChangePasswordForm();
        });
        ['oldPassword', 'newPassword', 'confirmPassword'].forEach(function (id) {
            var el = document.getElementById(id);
            if (el) el.addEventListener('input', function () {
                var m = document.getElementById('changePasswordMessage');
                if (m) { m.textContent = ''; m.className = 'dg-cp-msg'; m.removeAttribute('style'); }
            });
        });
    }
}

function closeChangePasswordForm() {
    var modal = document.getElementById('changePasswordModal');
    if (modal) modal.style.display = 'none';
    var msg = document.getElementById('changePasswordMessage');
    if (msg) { msg.textContent = ''; msg.className = 'dg-cp-msg'; msg.removeAttribute('style'); }
    ['oldPassword', 'newPassword', 'confirmPassword'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) { el.value = ''; el.type = 'password'; }
    });
    if (modal) {
        modal.querySelectorAll('.dg-cp-eye.active').forEach(function (b) { b.classList.remove('active'); });
        var btn = modal.querySelector('button[type="submit"], #btnChangePasswordSubmit');
        if (btn) btn.disabled = false;
    }
}

function toggleCpEye(inputId, btn) {
    var el = document.getElementById(inputId);
    if (!el) return;
    var show = el.type === 'password';
    el.type = show ? 'text' : 'password';
    if (btn) btn.classList.toggle('active', show);
    el.focus();
}

function setCpMessage(text, kind) {
    var msg = document.getElementById('changePasswordMessage');
    if (!msg) return;
    msg.removeAttribute('style');
    msg.textContent = text || '';
    msg.className = text ? ('dg-cp-msg show ' + (kind || 'err')) : 'dg-cp-msg';
}

function submitChangePassword() {
    var oldEl = document.getElementById('oldPassword');
    var newEl = document.getElementById('newPassword');
    var cfmEl = document.getElementById('confirmPassword');
    var oldPass = oldEl ? oldEl.value : '';
    var newPass = newEl ? newEl.value : '';
    var confirmPass = cfmEl ? cfmEl.value : '';

    setCpMessage('');

    if (!oldPass || !newPass || !confirmPass) {
        setCpMessage('Vui lòng nhập đầy đủ cả 3 trường mật khẩu.', 'warn');
        if (!oldPass && oldEl) oldEl.focus();
        else if (!newPass && newEl) newEl.focus();
        else if (cfmEl) cfmEl.focus();
        return;
    }

    if (newPass.length < 6) {
        setCpMessage('Mật khẩu mới nên có ít nhất 6 ký tự.', 'warn');
        if (newEl) newEl.focus();
        return;
    }

    if (newPass !== confirmPass) {
        setCpMessage('Mật khẩu xác nhận không trùng khớp với mật khẩu mới.', 'err');
        if (cfmEl) cfmEl.focus();
        return;
    }

    if (oldPass === newPass) {
        setCpMessage('Mật khẩu mới không được trùng với mật khẩu hiện tại.', 'warn');
        if (newEl) newEl.focus();
        return;
    }

    var userName = (window.gAllObj && window.gAllObj.VarLists && window.gAllObj.VarLists.UserName)
        || (document.getElementById('lblUserName') ? document.getElementById('lblUserName').textContent.trim() : '');
    if (typeof window.socket !== 'undefined' && window.socket) {
        var modal = document.getElementById('changePasswordModal');
        var sBtn = modal ? modal.querySelector('button[type="submit"], #btnChangePasswordSubmit') : null;
        if (sBtn) {
            sBtn.disabled = true;
            setTimeout(function () { if (sBtn) sBtn.disabled = false; }, 8000);
        }
        window.socket.emit('changePassword', { userId: userName, oldPass: oldPass, newPass: newPass });
    } else {
        setCpMessage('Chưa kết nối tới máy chủ xác thực. Vui lòng tải lại trang.', 'err');
    }
}
