import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { 
    getFirestore, doc, setDoc, getDoc, collection, addDoc, query, 
    onSnapshot, serverTimestamp, orderBy, updateDoc, arrayUnion, where, 
    getDocs, deleteDoc, arrayRemove, writeBatch
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

// --- 1. CONFIGURATION & INITIALIZATION ---
const firebaseConfig = {
    apiKey: "AIzaSyA5MjDd_fxQK8juEUVR4h1y2oQNL-HZS9c",
    authDomain: "mychatapp-e06e3.firebaseapp.com",
    projectId: "mychatapp-e06e3",
    storageBucket: "mychatapp-e06e3.firebasestorage.app",
    messagingSenderId: "786291064881",
    appId: "1:786291064881:web:ece2d3be3b404ef58fd510"
};
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// --- 2. DOM ELEMENT REFERENCES ---
const appContainer = document.getElementById('app-container');
const authContainer = document.getElementById('auth-container');
const loginFormContainer = document.getElementById('login-form-container');
const registerFormContainer = document.getElementById('register-form-container');
const loginForm = document.getElementById('login-form');
const registerForm = document.getElementById('register-form');
const logoutButton = document.getElementById('logout-button');
const usernameDisplay = document.getElementById('username-display');
const showRegisterLink = document.getElementById('show-register-link');
const showLoginLink = document.getElementById('show-login-link');
const groupsList = document.getElementById('groups-list');
const groupsView = document.getElementById('groups-view');
const chatView = document.getElementById('chat-view');
const backToGroupsButton = document.getElementById('back-to-groups-button');
const chatGroupName = document.getElementById('chat-group-name');
const messagesContainer = document.getElementById('messages-container');
const createGroupModal = document.getElementById('create-group-modal');
const membersModal = document.getElementById('members-modal');
const confirmModal = document.getElementById('confirm-modal');
const openCreateGroupModalButton = document.getElementById('open-create-group-modal-button');
const closeCreateGroupModalButton = document.getElementById('close-create-group-modal-button');
const createGroupForm = document.getElementById('create-group-form');
const openMembersModalButton = document.getElementById('open-members-modal-button');
const closeMembersModalButton = document.getElementById('close-members-modal-button');
const membersList = document.getElementById('members-list');
const addMemberForm = document.getElementById('add-member-form');
const confirmOkButton = document.getElementById('confirm-ok-button');
const confirmCancelButton = document.getElementById('confirm-cancel-button');
const confirmMessage = document.getElementById('confirm-message');
const chatHeaderNormal = document.getElementById('chat-header-normal');
const chatHeaderSelection = document.getElementById('chat-header-selection');
const selectionCount = document.getElementById('selection-count');
const cancelSelectionButton = document.getElementById('cancel-selection-button');
const copySelectionButton = document.getElementById('copy-selection-button');
const deleteSelectionButton = document.getElementById('delete-selection-button');
const leaveGroupButton = document.getElementById('leave-group-button');

// --- 3. STATE MANAGEMENT ---
let currentUser = null;
let currentGroup = { id: null, data: null };
let messagesUnsubscribe = null;
let userCache = {};
let confirmCallback = null;
let isSelectionMode = false;
let selectedMessages = new Map();
let longPressTimer;

// --- 4. UI LOGIC ---
function openModal(modal) {
    modal.classList.remove('hidden');
    setTimeout(() => {
        modal.classList.remove('opacity-0');
        modal.querySelector('.modal-content').classList.remove('scale-95');
    }, 10);
}
function closeModal(modal) {
    modal.classList.add('opacity-0');
    modal.querySelector('.modal-content').classList.add('scale-95');
    setTimeout(() => modal.classList.add('hidden'), 300);
}
openCreateGroupModalButton.addEventListener('click', () => openModal(createGroupModal));
closeCreateGroupModalButton.addEventListener('click', () => closeModal(createGroupModal));
createGroupModal.addEventListener('click', (e) => { if (e.target === createGroupModal) closeModal(createGroupModal); });
openMembersModalButton.addEventListener('click', () => openModal(membersModal));
closeMembersModalButton.addEventListener('click', () => closeModal(membersModal));
membersModal.addEventListener('click', (e) => { if (e.target === membersModal) closeModal(membersModal); });
confirmCancelButton.addEventListener('click', () => closeModal(confirmModal));
confirmModal.addEventListener('click', (e) => { if (e.target === confirmModal) closeModal(confirmModal); });
confirmOkButton.addEventListener('click', () => {
    if (confirmCallback) confirmCallback();
    closeModal(confirmModal);
});
function showConfirmModal(message, callback) {
    confirmMessage.textContent = message;
    confirmCallback = callback;
    openModal(confirmModal);
}

async function showChatView(groupId, groupData) {
    currentGroup = { id: groupId, data: groupData };
    chatGroupName.textContent = groupData.groupName;
    await updateMembersModal(groupData);
    document.getElementById('main-header').classList.add('hidden');
    groupsView.classList.add('hidden');
    chatView.classList.remove('hidden');
    listenForMessages(groupId);
}

function showGroupsView() {
    if (messagesUnsubscribe) messagesUnsubscribe();
    exitSelectionMode();
    currentGroup = { id: null, data: null };
    document.getElementById('main-header').classList.remove('hidden');
    chatView.classList.add('hidden');
    groupsView.classList.remove('hidden');
}
backToGroupsButton.addEventListener('click', showGroupsView);
showRegisterLink.addEventListener('click', (e) => { e.preventDefault(); loginFormContainer.classList.add('hidden'); registerFormContainer.classList.remove('hidden'); });
showLoginLink.addEventListener('click', (e) => { e.preventDefault(); registerFormContainer.classList.add('hidden'); loginFormContainer.classList.remove('hidden'); });

// --- 5. AUTHENTICATION ---
logoutButton.addEventListener('click', () => signOut(auth));

onAuthStateChanged(auth, async (user) => {
    if (user) {
        currentUser = user;
        const userDoc = await getUserProfile(user.uid);
        if (userDoc) usernameDisplay.textContent = userDoc.username;
        authContainer.classList.add('hidden');
        appContainer.classList.remove('hidden');
        listenForGroups();
    } else {
        currentUser = null;
        showGroupsView();
        appContainer.classList.add('hidden');
        authContainer.classList.remove('hidden');
        loginFormContainer.classList.remove('hidden');
        registerFormContainer.classList.add('hidden');
    }
});

// --- 6. DATA LOGIC (GROUPS, MEMBERS, MESSAGES) ---
function listenForGroups() {
    const q = query(collection(db, 'groups'), orderBy("createdAt", "desc"));
    onSnapshot(q, (querySnapshot) => {
        groupsList.innerHTML = '';
        if (querySnapshot.empty) {
            groupsList.innerHTML = '<p class="text-gray-500 p-2">No groups found. Create one!</p>'; return;
        }
        querySnapshot.forEach((doc) => {
            const group = doc.data();
            if(group.members && group.members.includes(currentUser.uid)) {
                const groupElement = document.createElement('div');
                groupElement.className = 'p-4 rounded-lg shadow-lg cursor-pointer transition-all duration-300 glass-panel flex justify-between items-center';
                const groupNameSpan = document.createElement('span');
                groupNameSpan.textContent = group.groupName;
                groupNameSpan.className = 'flex-1';
                groupNameSpan.addEventListener('click', () => showChatView(doc.id, group));
                groupElement.appendChild(groupNameSpan);
                if (group.createdBy === currentUser.uid) {
                    const deleteButton = document.createElement('button');
                    deleteButton.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-red-400 hover:text-red-500"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>`;
                    deleteButton.className = 'p-2 rounded-full hover:bg-white/10 transition-colors';
                    deleteButton.addEventListener('click', (e) => {
                        e.stopPropagation();
                        deleteGroup(doc.id);
                    });
                    groupElement.appendChild(deleteButton);
                }
                groupsList.appendChild(groupElement);
            }
        });
    });
}

async function updateMembersModal(groupData) {
    membersList.innerHTML = '';
    const isCreator = currentUser && groupData.createdBy === currentUser.uid;
    addMemberForm.classList.toggle('hidden', !isCreator);
    addMemberForm.classList.toggle('flex', isCreator);
    leaveGroupButton.classList.toggle('hidden', isCreator);

    for (const memberId of groupData.members) {
        const user = await getUserProfile(memberId);
        const memberEl = document.createElement('div');
        memberEl.className = 'flex justify-between items-center';
        const nameEl = document.createElement('p');
        nameEl.className = 'text-gray-300';
        nameEl.textContent = user ? user.username : 'Unknown User';
        memberEl.appendChild(nameEl);
        if (isCreator && memberId !== currentUser.uid) {
            const removeButton = document.createElement('button');
            removeButton.textContent = 'Remove';
            removeButton.className = 'text-xs text-red-400 hover:underline';
            removeButton.addEventListener('click', () => removeMember(memberId));
            memberEl.appendChild(removeButton);
        }
        membersList.appendChild(memberEl);
    }
}

async function getUserProfile(userId) {
    if (userCache[userId]) return userCache[userId];
    const userDocRef = doc(db, 'users', userId);
    const userDoc = await getDoc(userDocRef);
    if (userDoc.exists()) {
        userCache[userId] = userDoc.data();
        return userCache[userId];
    }
    return null;
}

function listenForMessages(groupId) {
    messagesContainer.innerHTML = '<p class="text-gray-500 text-center">Loading messages...</p>';
    const q = query(collection(db, 'groups', groupId, 'messages'), orderBy("timestamp"));
    messagesUnsubscribe = onSnapshot(q, async (snapshot) => {
        messagesContainer.innerHTML = '';
        snapshot.forEach((doc) => {
            const message = doc.data();
            displayMessage(doc.id, message);
        });
        setTimeout(() => {
            messagesContainer.scrollTop = messagesContainer.scrollHeight;
        }, 100);
    });
}

function displayMessage(messageId, message) {
    const isCurrentUser = message.senderId === currentUser.uid;
    const msgWrapper = document.createElement('div');
    msgWrapper.dataset.messageId = messageId;
    msgWrapper.dataset.messageText = message.text || '';
    const time = message.timestamp ? new Date(message.timestamp.seconds * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
    
    if (isCurrentUser) {
        msgWrapper.className = `flex items-end space-x-2 my-2 justify-end`;
         msgWrapper.innerHTML = `
            <div class="flex flex-col items-end leading-none">
                <p class="text-xs font-bold text-cyan-400 mb-1">~ You</p>
                <p class="text-xs text-gray-400">${time}</p>
            </div>
            <div class="message-bubble p-3 rounded-2xl max-w-xs md:max-w-md bg-cyan-600 text-white rounded-br-none relative group cursor-pointer">
                <p class="text-base break-words">${message.text}</p>
            </div>
        `;
    } else {
        msgWrapper.className = `flex items-end space-x-2 my-2 justify-start`;
        msgWrapper.innerHTML = `
            <div class="message-bubble p-3 rounded-2xl max-w-xs md:max-w-md bg-gray-700 rounded-bl-none">
               <p class="text-base break-words">${message.text}</p>
            </div>
            <div class="flex flex-col items-start leading-none">
                <p class="text-xs font-bold text-cyan-400 mb-1">~ ${message.senderName || 'User'}</p>
                <p class="text-xs text-gray-400">${time}</p>
            </div>
        `;
    }
    messagesContainer.appendChild(msgWrapper);
    if(selectedMessages.has(messageId)) {
        msgWrapper.querySelector('.message-bubble').classList.add('message-selected');
    }
}

document.getElementById('message-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const messageInput = document.getElementById('message-input');
    const text = messageInput.value.trim();
    if (text && currentUser && currentGroup.id) {
        try {
            const senderName = usernameDisplay.textContent || 'User';
            await addDoc(collection(db, 'groups', currentGroup.id, 'messages'), { 
                text: text, 
                senderId: currentUser.uid, 
                senderName: senderName,
                timestamp: serverTimestamp() 
            });
            messageInput.value = '';
        } catch (error) { console.error("Error sending message:", error); }
    }
});

// --- 7. SELECTION & DELETE LOGIC ---
function enterSelectionMode() { isSelectionMode = true; chatHeaderNormal.classList.add('hidden'); chatHeaderSelection.classList.remove('hidden'); updateSelectionCount(); }
function exitSelectionMode() { isSelectionMode = false; chatHeaderNormal.classList.remove('hidden'); chatHeaderSelection.classList.add('hidden'); selectedMessages.clear(); document.querySelectorAll('.message-selected').forEach((el) => el.classList.remove('message-selected')); }
function updateSelectionCount() { selectionCount.textContent = `${selectedMessages.size} selected`; }
function toggleMessageSelection(wrapper) { const messageId = wrapper.dataset.messageId; const messageText = wrapper.dataset.messageText; const bubble = wrapper.querySelector('.message-bubble'); if (selectedMessages.has(messageId)) { selectedMessages.delete(messageId); bubble.classList.remove('message-selected'); } else { selectedMessages.set(messageId, messageText); bubble.classList.add('message-selected'); } if (selectedMessages.size === 0) { exitSelectionMode(); } else { updateSelectionCount(); } }
messagesContainer.addEventListener('mousedown', (e) => { const wrapper = e.target.closest('.message-bubble')?.parentElement; if (!wrapper || wrapper.className.includes('justify-start')) return; longPressTimer = setTimeout(() => { if (!isSelectionMode) enterSelectionMode(); toggleMessageSelection(wrapper); }, 500); });
messagesContainer.addEventListener('mouseup', () => clearTimeout(longPressTimer));
messagesContainer.addEventListener('click', (e) => { if (!isSelectionMode) return; const wrapper = e.target.closest('.message-bubble')?.parentElement; if (!wrapper || wrapper.className.includes('justify-start')) return; toggleMessageSelection(wrapper); });
cancelSelectionButton.addEventListener('click', exitSelectionMode);
copySelectionButton.addEventListener('click', () => { const textToCopy = Array.from(selectedMessages.values()).join('\n'); navigator.clipboard.writeText(textToCopy).then(() => exitSelectionMode()); });
deleteSelectionButton.addEventListener('click', () => { const messageCount = selectedMessages.size; if (messageCount === 0) return; showConfirmModal(`Delete ${messageCount} message(s) permanently?`, async () => { const batch = writeBatch(db); selectedMessages.forEach((_text, id) => { const messageRef = doc(db, 'groups', currentGroup.id, 'messages', id); batch.delete(messageRef); }); try { await batch.commit(); } catch (error) { console.error("Error deleting messages:", error); } exitSelectionMode(); }); });
function removeMember(memberIdToRemove) { showConfirmModal("Remove this member from the group?", async () => { try { const groupDocRef = doc(db, 'groups', currentGroup.id); await updateDoc(groupDocRef, { members: arrayRemove(memberIdToRemove) }); const updatedGroupDoc = await getDoc(groupDocRef); if (updatedGroupDoc.exists()) { currentGroup.data = updatedGroupDoc.data(); await updateMembersModal(currentGroup.data); } } catch (error) { console.error("Error removing member:", error); } }); }
function deleteGroup(groupId) { showConfirmModal("Delete this group? This cannot be undone.", async () => { try { const groupDocRef = doc(db, 'groups', groupId); await deleteDoc(groupDocRef); } catch (error) { console.error("Error deleting group:", error); } }); }
leaveGroupButton.addEventListener('click', () => { if (!currentGroup.id || !currentUser) return; showConfirmModal("Are you sure you want to leave this group?", async () => { try { const groupDocRef = doc(db, 'groups', currentGroup.id); await updateDoc(groupDocRef, { members: arrayRemove(currentUser.uid) }); closeModal(membersModal); showGroupsView(); } catch (error) { console.error("Error leaving group:", error); } }); });

// --- 8. AUTH FORMS (Corrected) ---
registerForm.addEventListener('submit', async (e) => { 
    e.preventDefault(); 
    document.getElementById('register-error').textContent = ''; 
    const username = document.getElementById('register-username').value; 
    const email = document.getElementById('register-email').value; 
    const password = document.getElementById('register-password').value; 
    try { 
        const userCredential = await createUserWithEmailAndPassword(auth, email, password); 
        await setDoc(doc(db, 'users', userCredential.user.uid), { username, email }); 
    } catch (error) { 
        document.getElementById('register-error').textContent = error.message; 
    } 
});

loginForm.addEventListener('submit', async (e) => { 
    e.preventDefault(); 
    document.getElementById('login-error').textContent = ''; 
    const email = document.getElementById('login-email').value; 
    const password = document.getElementById('login-password').value; 
    try { 
        await signInWithEmailAndPassword(auth, email, password); 
    } catch (error) { 
        document.getElementById('login-error').textContent = error.message; 
    } 
});

createGroupForm.addEventListener('submit', async (e) => { 
    e.preventDefault(); 
    const groupNameInput = document.getElementById('group-name-input'); 
    const groupName = groupNameInput.value.trim(); 
    if (groupName && currentUser) { 
        try { 
            await addDoc(collection(db, 'groups'), { 
                groupName, 
                createdBy: currentUser.uid, 
                createdAt: serverTimestamp(), 
                lastActivity: serverTimestamp(), 
                members: [currentUser.uid] 
            }); 
            groupNameInput.value = ''; 
            closeModal(createGroupModal); 
        } catch (error) { 
            console.error("Error creating group:", error); 
        } 
    } 
});

addMemberForm.addEventListener('submit', async (e) => { 
    e.preventDefault(); 
    const usernameInput = document.getElementById('add-member-username'); 
    const username = usernameInput.value.trim(); 
    if (!username || !currentGroup.id) return; 
    try { 
        const q = query(collection(db, 'users'), where("username", "==", username)); 
        const querySnapshot = await getDocs(q); 
        if (querySnapshot.empty) { 
            alert("User not found."); 
            return; 
        } 
        const userToAddId = querySnapshot.docs[0].id; 
        const groupDocRef = doc(db, 'groups', currentGroup.id); 
        await updateDoc(groupDocRef, { members: arrayUnion(userToAddId) }); 
        usernameInput.value = ''; 
        const updatedGroupDoc = await getDoc(groupDocRef); 
        if (updatedGroupDoc.exists()) { 
             currentGroup.data = updatedGroupDoc.data(); 
             await updateMembersModal(currentGroup.data); 
        } 
    } catch (error) { 
        console.error("Error adding member:", error); 
    } 
});

