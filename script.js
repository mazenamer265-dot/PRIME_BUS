// ⚠️ حط بيانات مشروعك من Supabase هنا (من Project Settings -> API)
const SUPABASE_URL = 'https://hamtimanhfpwkxrbgqhc.supabase.co/';
const SUPABASE_KEY = 'sb_publishable_g82DavOOppV11l9NiRJ83Q_KMQWKED8';

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);



// باسورد الأدمن
const ADMIN_PASS = 'Amer1975';

let currentAdminTab = 'going';
let allVotes = [];
let allStations = [];
let allPickups = [];
let votingClosedUntil = null; // توقيت إعادة الفتح

// تاريخ اليوم بتوقيت الجهاز المحلي (يصفر الساعة 12 بالليل بالظبط)
const now = new Date();
const todayISO = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

document.getElementById('today-date').textContent = now.toLocaleDateString('ar-EG', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
});

// ================= التنقل بين الواجهات =================
function showUserView() {
    document.getElementById('user-view').classList.remove('hidden');
    document.getElementById('admin-view').classList.add('hidden');
    document.getElementById('btn-show-user').classList.add('active');
    document.getElementById('btn-show-admin').classList.remove('active');
    fetchVotingSettings();
}

function openAdminModal() {
    document.getElementById('admin-password-input').value = '';
    document.getElementById('modal-error').textContent = '';
    document.getElementById('admin-modal').classList.remove('hidden');
}

function closeAdminModal() {
    document.getElementById('admin-modal').classList.add('hidden');
}

function checkAdminPassword() {
    const pass = document.getElementById('admin-password-input').value;
    if (pass === ADMIN_PASS) {
        closeAdminModal();
        document.getElementById('user-view').classList.add('hidden');
        document.getElementById('admin-view').classList.remove('hidden');
        document.getElementById('btn-show-user').classList.remove('active');
        document.getElementById('btn-show-admin').classList.add('active');
        fetchVotingSettings();
        fetchStationsAndPickups();
        fetchVotes();
    } else {
        document.getElementById('modal-error').textContent = '❌ كلمة المرور غير صحيحة!';
    }
}

// ================= التحكم في إيقاف / فتح التصويت (12 ساعة) =================
function isVotingClosed() {
    if (!votingClosedUntil) return false;
    return new Date() < new Date(votingClosedUntil);
}

async function fetchVotingSettings() {
    const { data, error } = await supabaseClient
        .from('app_settings')
        .select('voting_closed_until')
        .eq('id', 1)
        .single();

    if (!error && data) {
        votingClosedUntil = data.voting_closed_until;
    }
    updateVotingStatusUI();
}

function updateVotingStatusUI() {
    const closed = isVotingClosed();

    // 1. واجهة المستخدم
    const closedBanner = document.getElementById('voting-closed-banner');
    const formCard = document.getElementById('vote-form-card');
    const reopenText = document.getElementById('reopen-time-text');

    if (closed) {
        closedBanner.classList.remove('hidden');
        formCard.classList.add('hidden');
        const reopenDate = new Date(votingClosedUntil);
        reopenText.textContent = reopenDate.toLocaleString('ar-EG', {
            weekday: 'short',
            hour: '2-digit',
            minute: '2-digit',
            day: 'numeric',
            month: 'numeric'
        });
    } else {
        closedBanner.classList.add('hidden');
        formCard.classList.remove('hidden');
    }

    // 2. واجهة الأدمن
    const adminStatus = document.getElementById('admin-voting-status');
    const toggleBtn = document.getElementById('toggle-voting-btn');
    const note = document.getElementById('admin-voting-note');

    if (closed) {
        const reopenDate = new Date(votingClosedUntil);
        const formatted = reopenDate.toLocaleString('ar-EG', {
            hour: '2-digit',
            minute: '2-digit',
            day: 'numeric',
            month: 'numeric'
        });
        adminStatus.textContent = 'مغلق مؤقتاً';
        adminStatus.className = 'status-pill closed';
        toggleBtn.textContent = '✅ فتح التصويت الآن';
        toggleBtn.className = 'btn btn-going btn-sm';
        note.textContent = `التصويت مغلق حالياً وسيُفتح تلقائياً الساعة: ${formatted}`;
    } else {
        adminStatus.textContent = 'مفتوح الآن';
        adminStatus.className = 'status-pill open';
        toggleBtn.textContent = '⛔ إيقاف التصويت';
        toggleBtn.className = 'btn btn-not-going btn-sm';
        note.textContent = 'عند الضغط على "إيقاف التصويت"، سيُغلق فوراً ويُفتح تلقائياً بعد 12 ساعة.';
    }
}

async function toggleVotingStatus() {
    let newClosedUntil = null;

    if (!isVotingClosed()) {
        // إيقاف التصويت لمدة 12 ساعة من اللحظة الحالية
        const future = new Date(Date.now() + 12 * 60 * 60 * 1000);
        newClosedUntil = future.toISOString();
    }

    const { error } = await supabaseClient
        .from('app_settings')
        .update({ voting_closed_until: newClosedUntil })
        .eq('id', 1);

    if (error) {
        alert('حصل خطأ أثناء تحديث حالة التصويت، تأكد من إنشاء جدول app_settings في Supabase.');
        return;
    }

    votingClosedUntil = newClosedUntil;
    updateVotingStatusUI();
}

// ================= إدارة المحطات وأماكن الركوب =================
async function fetchStationsAndPickups() {
    const [stationsRes, pickupsRes] = await Promise.all([
        supabaseClient.from('stations').select('*').order('id', { ascending: true }),
        supabaseClient.from('pickup_points').select('*').order('id', { ascending: true })
    ]);

    allStations = stationsRes.data || [];
    allPickups = pickupsRes.data || [];

    // 1. القائمة المنسدلة للمحطات (واجهة المستخدم)
    const userStationSelect = document.getElementById('rider-station');
    if (allStations.length === 0) {
        userStationSelect.innerHTML = '<option value="">لا توجد محطات مضافة حالياً</option>';
    } else {
        userStationSelect.innerHTML = '<option value="">-- اختر المحطة --</option>' +
            allStations.map(s => `<option value="${s.name}" data-id="${s.id}">${s.name}</option>`).join('');
    }
    onStationChange();

    // 2. القائمة المنسدلة للمحطات (داخل الأدمن لإضافة مكان ركوب)
    const adminPickupSelect = document.getElementById('admin-pickup-station-select');
    if (allStations.length === 0) {
        adminPickupSelect.innerHTML = '<option value="">أضف محطة أولاً</option>';
    } else {
        adminPickupSelect.innerHTML = '<option value="">-- اختر المحطة --</option>' +
            allStations.map(s => `<option value="${s.id}">${s.name}</option>`).join('');
    }

    // 3. عرض المحطات في الأدمن
    const adminStationsList = document.getElementById('admin-stations-list');
    adminStationsList.innerHTML = allStations.length === 0
        ? '<li class="empty-state">لم تقم بإضافة محطات بعد.</li>'
        : allStations.map(s => `
            <li class="station-tag">
                <span>${s.name}</span>
                <button onclick="deleteStation(${s.id})" title="حذف المحطة">×</button>
            </li>
        `).join('');

    // 4. عرض أماكن الركوب في الأدمن
    const adminPickupsList = document.getElementById('admin-pickups-list');
    adminPickupsList.innerHTML = allPickups.length === 0
        ? '<li class="empty-state">لم تقم بإضافة أماكن ركوب بعد.</li>'
        : allPickups.map(p => {
            const st = allStations.find(s => s.id === p.station_id);
            const stName = st ? st.name : 'محطة';
            return `
                <li class="station-tag">
                    <span><strong>${stName}:</strong> ${p.name}</span>
                    <button onclick="deletePickupPoint(${p.id})" title="حذف مكان الركوب">×</button>
                </li>
            `;
        }).join('');
}

// تغيير قائمة "مكان الركوب" تلقائياً عند اختيار المحطة
function onStationChange() {
    const stationSelect = document.getElementById('rider-station');
    const pickupSelect = document.getElementById('rider-pickup');
    const selectedOption = stationSelect.options[stationSelect.selectedIndex];
    const stationId = selectedOption ? Number(selectedOption.getAttribute('data-id')) : null;

    if (!stationId) {
        pickupSelect.innerHTML = '<option value="">-- اختر المحطة أولاً --</option>';
        pickupSelect.disabled = true;
        return;
    }

    const filteredPickups = allPickups.filter(p => p.station_id === stationId);
    if (filteredPickups.length === 0) {
        pickupSelect.innerHTML = '<option value="">لا توجد أماكن ركوب لهذه المحطة</option>';
        pickupSelect.disabled = true;
    } else {
        pickupSelect.innerHTML = '<option value="">-- اختر مكان الركوب --</option>' +
            filteredPickups.map(p => `<option value="${p.name}">${p.name}</option>`).join('');
        pickupSelect.disabled = false;
    }
}

async function addStation() {
    const input = document.getElementById('new-station-name');
    const name = input.value.trim();
    if (!name) return;

    const { error } = await supabaseClient.from('stations').insert([{ name }]);
    if (error) {
        alert('حصل خطأ أو المحطة موجودة بالفعل!');
    } else {
        input.value = '';
        fetchStationsAndPickups();
    }
}

async function deleteStation(id) {
    if (!confirm('متأكد إنك عايز تحذف المحطة دي (وأماكن الركوب التابعة ليها)؟')) return;
    await supabaseClient.from('stations').delete().eq('id', id);
    fetchStationsAndPickups();
}

async function addPickupPoint() {
    const stationId = Number(document.getElementById('admin-pickup-station-select').value);
    const input = document.getElementById('new-pickup-name');
    const name = input.value.trim();

    if (!stationId) {
        alert('من فضلك اختر المحطة الأول!');
        return;
    }
    if (!name) {
        alert('من فضلك اكتب اسم مكان الركوب!');
        return;
    }

    const { error } = await supabaseClient
        .from('pickup_points')
        .insert([{ station_id: stationId, name }]);

    if (error) {
        alert('حصل خطأ أثناء إضافة مكان الركوب!');
    } else {
        input.value = '';
        fetchStationsAndPickups();
    }
}

async function deletePickupPoint(id) {
    if (!confirm('متأكد إنك عايز تحذف مكان الركوب ده؟')) return;
    await supabaseClient.from('pickup_points').delete().eq('id', id);
    fetchStationsAndPickups();
}

// ================= التصويت (للمستخدم) =================
async function submitVote(status) {
    if (isVotingClosed()) {
        updateVotingStatusUI();
        return;
    }

    const nameInput = document.getElementById('rider-name');
    const stationSelect = document.getElementById('rider-station');
    const pickupSelect = document.getElementById('rider-pickup');
    const roleRadio = document.querySelector('input[name="rider-role"]:checked');
    const statusMsg = document.getElementById('status-message');

    const name = nameInput.value.trim();
    const station = stationSelect.value;
    const pickup = pickupSelect.value;
    const role = roleRadio ? roleRadio.value : '';

    if (!name) {
        statusMsg.textContent = '⚠️ من فضلك اكتب اسمك الأول!';
        statusMsg.className = 'status-message status-error';
        return;
    }
    if (!role) {
        statusMsg.textContent = '⚠️ من فضلك اختر صفتك (طالب ولا دكتور)!';
        statusMsg.className = 'status-message status-error';
        return;
    }
    if (!station) {
        statusMsg.textContent = '⚠️ من فضلك اختر المحطة!';
        statusMsg.className = 'status-message status-error';
        return;
    }
    if (!pickup) {
        statusMsg.textContent = '⚠️ من فضلك اختر مكان الركوب!';
        statusMsg.className = 'status-message status-error';
        return;
    }

    statusMsg.textContent = 'جاري التسجيل...';
    statusMsg.className = 'status-message';

    const { error } = await supabaseClient
        .from('votes')
        .insert([{
            student_name: name,
            role: role,
            station_name: station,
            pickup_point: pickup,
            status: status,
            vote_date: todayISO
        }]);

    if (error) {
        console.error(error);
        statusMsg.textContent = '❌ حصل خطأ في الإرسال، تأكد من إعدادات Supabase.';
        statusMsg.className = 'status-message status-error';
    } else {
        nameInput.value = '';
        stationSelect.value = '';
        onStationChange();
        roleRadio.checked = false;
        statusMsg.textContent = status === 'going'
            ? '✅ تم تسجيلك في رحلة اليوم بنجاح!'
            : 'تم تسجيل اعتذارك عن رحلة اليوم.';
        statusMsg.className = 'status-message status-success';
    }
}

// ================= جلب البيانات وعرضها في الأدمن =================
async function fetchVotes() {
    const { data, error } = await supabaseClient
        .from('votes')
        .select('*')
        .eq('vote_date', todayISO)
        .order('created_at', { ascending: false });

    if (error) {
        console.error(error);
        return;
    }

    allVotes = data || [];
    updateAdminUI();
}

function updateAdminUI() {
    const goingList = allVotes.filter(v => v.status === 'going');
    const notGoingList = allVotes.filter(v => v.status === 'not_going');

    document.getElementById('admin-count-going').textContent = goingList.length;
    document.getElementById('admin-count-not-going').textContent = notGoingList.length;
    document.getElementById('tab-count-going').textContent = goingList.length;
    document.getElementById('tab-count-not-going').textContent = notGoingList.length;

    const listEl = document.getElementById('admin-votes-list');
    const activeList = currentAdminTab === 'going' ? goingList : notGoingList;

    if (activeList.length === 0) {
        listEl.innerHTML = '<li class="empty-state">لا توجد بيانات مسجلة في هذه القائمة اليوم.</li>';
        return;
    }

    listEl.innerHTML = activeList.map(item => `
        <li class="student-item ${item.status === 'not_going' ? 'not-going-item' : ''}">
            <div class="student-top">
                <span>${item.student_name}</span>
                <span class="badge badge-role">${item.role === 'دكتور' ? '👨‍🏫 دكتور' : '🎓 طالب'}</span>
            </div>
            <div class="student-meta">
                <span class="badge badge-station">📍 ${item.station_name}</span>
                ${item.pickup_point ? `<span class="badge badge-pickup">🚏 ${item.pickup_point}</span>` : ''}
            </div>
        </li>
    `).join('');
}

function switchAdminTab(tab) {
    currentAdminTab = tab;
    const buttons = document.querySelectorAll('.tab-btn');
    buttons[0].classList.toggle('active', tab === 'going');
    buttons[1].classList.toggle('active', tab === 'not_going');
    updateAdminUI();
}

// تشغيل جلب البيانات أول ما الصفحة تفتح
fetchVotingSettings();
fetchStationsAndPickups();