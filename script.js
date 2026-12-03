// IMPORTAÇÃO DOS MÓDULOS DO FIREBASE (via CDN, funciona direto no GitHub Pages)
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getAuth, signInWithPopup, GoogleAuthProvider, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { getFirestore, collection, addDoc, getDocs, deleteDoc, doc, query, orderBy } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

// CONFIGURAÇÃO DO FIREBASE (projeto: site-acessibilidade-53708)
const firebaseConfig = {
  apiKey: "AIzaSyB0njL4KFRcyodBUdTE6bU86GOlTLCPoZA",
  authDomain: "site-acessibilidade-53708.firebaseapp.com",
  projectId: "site-acessibilidade-53708",
  storageBucket: "site-acessibilidade-53708.firebasestorage.app",
  messagingSenderId: "396912546178",
  appId: "1:396912546178:web:8a91c20db663a300f93f9b",
  measurementId: "G-E0XYYH3WFL"
};

// INICIALIZAÇÃO
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const provider = new GoogleAuthProvider();

let currentUser = null;
let recognition;
let fullText = ""; 

// ESTADOS E CONTROLE DA GRAVAÇÃO / LEITURA DE VOZ
let isPaused = false;
let isRecording = false;

// FILA DE LEITURA EM VOZ ALTA
let speechQueue = [];
let isSpeaking = false;
let availableVoices = [];

// ELEMENTOS DA TELA
const btnStart = document.getElementById('btn-start');
const btnPause = document.getElementById('btn-pause');
const btnStop = document.getElementById('btn-stop');
const btnSave = document.getElementById('btn-save');
const transcriptionBox = document.getElementById('transcription-box');
const summaryBox = document.getElementById('summary-box');
const btnLogin = document.getElementById('btn-login');
const btnLogout = document.getElementById('btn-logout');
const userInfo = document.getElementById('user-info');
const userName = document.getElementById('user-name');

// --- PREPARAÇÃO DAS VOZES DO NAVEGADOR ---
function loadVoices() {
    if ('speechSynthesis' in window) {
        availableVoices = window.speechSynthesis.getVoices();
    }
}
if ('speechSynthesis' in window) {
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
}

// --- NOTIFICAÇÃO PERSONALIZADA (TOAST) ---
function showToast(message, type = 'success') {
    const toast = document.getElementById('toast');
    const toastMessage = document.getElementById('toast-message');
    const toastIcon = document.getElementById('toast-icon');

    if (!toast) return;

    toastMessage.textContent = message;

    if (type === 'error') {
        toast.classList.add('toast-error');
        toastIcon.textContent = '⚠️';
    } else {
        toast.classList.remove('toast-error');
        toastIcon.textContent = '✅';
    }

    toast.classList.add('show');

    setTimeout(() => {
        toast.classList.remove('show');
    }, 3500);
}

// --- AUTENTICAÇÃO (LOGIN / LOGOUT) ---
btnLogin.addEventListener('click', () => {
    signInWithPopup(auth, provider).catch(err => {
        console.error("Erro no login:", err.code, err.message);

        // Usuário apenas fechou a janela: não é um erro de verdade
        if (err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request') {
            return;
        }

        let msg = "Erro ao realizar o login (" + err.code + ").";
        if (err.code === 'auth/unauthorized-domain') {
            msg = "Domínio não autorizado no Firebase. Adicione-o em Authentication > Configurações.";
        } else if (err.code === 'auth/popup-blocked') {
            msg = "O navegador bloqueou a janela de login. Libere pop-ups e tente de novo.";
        } else if (err.code === 'auth/operation-not-allowed') {
            msg = "O login com Google não está ativado no Firebase.";
        }
        showToast(msg, "error");
    });
});

btnLogout.addEventListener('click', () => {
    signOut(auth).then(() => {
        showToast("Você saiu da sua conta.");
    });
});

onAuthStateChanged(auth, (user) => {
    if (user) {
        currentUser = user;
        btnLogin.style.display = 'none';
        userInfo.style.display = 'flex';
        const nomeCompleto = user.displayName || user.email || "usuário";
        userName.textContent = `Olá, ${nomeCompleto.split(' ')[0]}`;
        renderHistory();
    } else {
        currentUser = null;
        btnLogin.style.display = 'inline-block';
        userInfo.style.display = 'none';
        document.getElementById('history-list').innerHTML = '<p class="empty-history-msg">Faça login para ver suas aulas salvas.</p>';
    }
});

// --- LIMPAR TRANSCRIÇÃO E RESUMO ---
window.clearTranscription = function() {
    vibrateDiscrete();
    fullText = "";
    speechQueue = [];
    isSpeaking = false;
    isPaused = false;
    isRecording = false;
    if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
    }
    transcriptionBox.innerHTML = "O texto da aula aparecerá aqui assim que o professor começar a falar...";
    summaryBox.innerHTML = "O resumo gerado com base no que foi falado aparecerá aqui.";
    btnSave.disabled = true;
};

// --- SISTEMA DE LEITURA EM VOZ ALTA (FILA) ---
function queueSpeech(text) {
    if (!('speechSynthesis' in window) || !text.trim()) return;
    
    speechQueue.push(text.trim());
    processSpeechQueue();
}

function processSpeechQueue() {
    if (isSpeaking || speechQueue.length === 0) return;
    if (!('speechSynthesis' in window)) return;

    isSpeaking = true;
    const textToSpeak = speechQueue.shift();
    const utterance = new SpeechSynthesisUtterance(textToSpeak);
    
    utterance.lang = 'pt-BR';
    utterance.rate = 1.0;

    if (availableVoices.length === 0) loadVoices();
    const ptVoice = availableVoices.find(v => v.lang.includes('pt') || v.lang.includes('PT'));
    if (ptVoice) utterance.voice = ptVoice;

    utterance.onend = () => {
        isSpeaking = false;
        setTimeout(processSpeechQueue, 50);
    };

    utterance.onerror = (e) => {
        console.warn("Aviso na síntese de voz:", e);
        isSpeaking = false;
        setTimeout(processSpeechQueue, 50);
    };

    if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
    }

    window.speechSynthesis.speak(utterance);
}

function speakTextDirect(text) {
    if ('speechSynthesis' in window && text.trim() !== "") {
        window.speechSynthesis.cancel();
        speechQueue = [];
        isSpeaking = false;
        
        setTimeout(() => {
            const utterance = new SpeechSynthesisUtterance(text);
            utterance.lang = 'pt-BR';
            utterance.rate = 1.0;
            
            if (availableVoices.length === 0) loadVoices();
            const ptVoice = availableVoices.find(v => v.lang.includes('pt') || v.lang.includes('PT'));
            if (ptVoice) utterance.voice = ptVoice;

            if (window.speechSynthesis.paused) {
                window.speechSynthesis.resume();
            }

            window.speechSynthesis.speak(utterance);
        }, 100);
    }
}

// --- RECONHECIMENTO DE VOZ ---
if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    recognition = new SpeechRecognition();
    
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'pt-BR';

    recognition.onresult = (event) => {
        // Se estiver pausado, ignora novos inputs capturados
        if (isPaused) return;

        let interimTranscript = '';
        let newFinalChunk = '';

        for (let i = event.resultIndex; i < event.results.length; ++i) {
            const transcriptChunk = event.results[i][0].transcript;
            
            if (event.results[i].isFinal) {
                newFinalChunk += transcriptChunk + " ";
            } else {
                interimTranscript += transcriptChunk;
            }
        }

        if (newFinalChunk) {
            fullText += newFinalChunk;
            btnSave.disabled = false;
            vibrateDiscrete();
            
            // Adiciona a frase capturada à fila de leitura
            queueSpeech(newFinalChunk);
        }

        transcriptionBox.innerHTML = fullText + '<span style="opacity: 0.5">' + interimTranscript + '</span>';
    };

    recognition.onerror = (event) => {
        console.error("Erro no reconhecimento de voz:", event.error);
        if (event.error === 'not-allowed') {
            showToast("Permissão de microfone negada no navegador.", "error");
        }
    };

    recognition.onend = () => {
        if (isRecording && !isPaused) {
            try { recognition.start(); } catch(e) {}
        }
    };

    // BOTÃO: INICIAR AULA
    btnStart.addEventListener('click', () => {
        fullText = "";
        speechQueue = [];
        isSpeaking = false;
        isPaused = false;
        isRecording = true;
        
        if ('speechSynthesis' in window) {
            window.speechSynthesis.cancel();
            if (window.speechSynthesis.paused) window.speechSynthesis.resume();
        }
        
        try { 
            recognition.start(); 
        } catch(e) {
            console.error("Erro ao iniciar:", e);
        }

        btnStart.disabled = true;
        btnPause.disabled = false;
        btnPause.innerHTML = '<span class="icon">⏸</span> Pausar';
        btnStop.disabled = false;
        transcriptionBox.innerHTML = "Ouvindo o professor...";
        vibrateDiscrete();
    });

    // BOTÃO: PAUSAR / RETOMAR AULA
    btnPause.addEventListener('click', () => {
        vibrateDiscrete();
        
        if (!isPaused) {
            // PAUSAR: Desliga apenas a captura do microfone.
            // O sintetizador CONTINUA falando até esvaziar a fila capturada até agora.
            isPaused = true;
            try { recognition.stop(); } catch(e) {}

            btnPause.innerHTML = '<span class="icon">▶</span> Retomar';
            showToast("Microfone pausado. Concluindo a leitura do áudio acumulado...");
        } else {
            // RETOMAR: Liga o microfone novamente para voltar a capturar.
            isPaused = false;
            try { recognition.start(); } catch(e) {}

            btnPause.innerHTML = '<span class="icon">⏸</span> Pausar';
            showToast("Gravação e captura retomadas.");
        }
    });

    // BOTÃO: PARAR AULA
    btnStop.addEventListener('click', () => {
        isRecording = false;
        isPaused = false;
        
        try { recognition.stop(); } catch(e) {}
        
        btnStart.disabled = false;
        btnPause.disabled = true;
        btnPause.innerHTML = '<span class="icon">⏸</span> Pausar';
        btnStop.disabled = true;
        vibrateDiscrete();
        showToast("Aula finalizada.");
    });
} else {
    transcriptionBox.innerHTML = "O navegador não suporta reconhecimento de voz local.";
    btnStart.disabled = true;
}

// --- ACESSIBILIDADE & UTILITÁRIOS ---
function vibrateDiscrete() {
    if (navigator.vibrate) navigator.vibrate(80);
}

window.testVibration = () => vibrateDiscrete();

window.toggleZoom = () => { 
    document.body.classList.toggle('large-text'); 
    vibrateDiscrete(); 

    if (document.body.classList.contains('large-text')) {
        showToast("Tamanho do texto aumentado!");
        speakTextDirect("Letra aumentada.");
    } else {
        showToast("Tamanho do texto restaurado.");
        speakTextDirect("Letra restaurada ao tamanho normal.");
    }
};

window.toggleContrast = () => {
    document.body.classList.toggle('high-contrast');
    vibrateDiscrete();

    if (document.body.classList.contains('high-contrast')) {
        speakTextDirect("Alto contraste ativado.");
    } else {
        speakTextDirect("Alto contraste desativado.");
    }
};

window.generateSummary = function() {
    vibrateDiscrete();
    if (fullText.trim() === "") {
        summaryBox.innerHTML = "Nada foi capturado para o resumo.";
        return;
    }
    const frases = fullText.split('. ');
    let resumoHtml = "<strong>Pontos principais anotados:</strong><ul>";
    let topicos = frases.filter(f => f.length > 15).slice(0, 5); 
    if(topicos.length === 0) topicos = ["Conteúdo curto capturado. Revise a transcrição completa."];
    topicos.forEach(topico => { resumoHtml += `<li>${topico}.</li>`; });
    resumoHtml += "</ul>";
    summaryBox.innerHTML = resumoHtml;
    
    speakTextDirect("Resumo gerado com sucesso.");
};

window.switchTab = function(tabName) {
    vibrateDiscrete();
    document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(content => content.classList.remove('active'));
    document.getElementById(`tab-${tabName}`).classList.add('active');
    document.getElementById(`content-${tabName}`).classList.add('active');
    if (tabName === 'history') renderHistory();
};

// --- ARMAZENAMENTO NO FIREBASE (BANCO DE DADOS PRIVADO) ---
window.saveCurrentClass = async function() {
    vibrateDiscrete();
    if (!currentUser) {
        showToast("Faça login para poder salvar a aula.", "error");
        return;
    }
    if (!fullText.trim()) return;

    const currentSummaryHtml = summaryBox.innerHTML;
    const isDefaultText = currentSummaryHtml.includes("O resumo gerado com base no que foi falado aparecerá aqui");
    const summaryToSave = (isDefaultText || !currentSummaryHtml.trim()) 
        ? "<p>Sem notas geradas.</p>" 
        : currentSummaryHtml;

    try {
        await addDoc(collection(db, "users", currentUser.uid, "classes"), {
            date: new Date().toLocaleString('pt-BR'),
            createdAt: new Date(),
            transcript: fullText,
            summary: summaryToSave
        });

        showToast("Aula salva com sucesso!");

        clearTranscription();
        speakTextDirect("Aula salva no histórico.");

    } catch (error) {
        console.error("Erro ao salvar aula:", error);
        showToast("Erro ao salvar a aula no banco de dados.", "error");
    }
};

// --- FUNÇÃO PARA REFALAR A AULA DO HISTÓRICO ---
window.speakClass = function(encTranscript, encSummary) {
    vibrateDiscrete();
    
    const transcript = decodeURIComponent(encTranscript);
    const summary = decodeURIComponent(encSummary).replace(/<[^>]*>?/gm, '');

    const fullSpeech = `Reproduzindo aula salva. Transcrição: ${transcript}. Resumo: ${summary}`;

    speakTextDirect(fullSpeech);
};

async function renderHistory() {
    const historyList = document.getElementById('history-list');
    if (!currentUser) {
        historyList.innerHTML = '<p class="empty-history-msg">Faça login para ver suas aulas salvas.</p>';
        return;
    }

    try {
        const q = query(collection(db, "users", currentUser.uid, "classes"), orderBy("createdAt", "desc"));
        const querySnapshot = await getDocs(q);

        if (querySnapshot.empty) {
            historyList.innerHTML = '<p class="empty-history-msg">Nenhuma aula salva na sua conta até o momento.</p>';
            return;
        }

        historyList.innerHTML = "";
        querySnapshot.forEach((docSnap) => {
            const item = docSnap.data();
            const id = docSnap.id;
            const itemElement = document.createElement('div');
            itemElement.className = 'history-item';
            itemElement.innerHTML = `
                <div class="history-item-header">
                    <div>
                        <span class="history-item-title">Aula Gravada</span>
                        <div class="history-item-date">${item.date}</div>
                    </div>
                    <div class="history-actions" style="display: flex; gap: 5px; flex-wrap: wrap;">
                        <button class="btn btn-primary" onclick="speakClass(\`${encodeURIComponent(item.transcript)}\`, \`${encodeURIComponent(item.summary)}\`)" style="padding: 5px 10px; font-size: 0.85rem;">🔊 Ouvir Aula</button>
                        <button class="btn btn-share" onclick="shareClass('${id}', \`${encodeURIComponent(item.transcript)}\`, \`${encodeURIComponent(item.summary)}\`, '${item.date}')" style="padding: 5px 10px; font-size: 0.85rem;">Compartilhar</button>
                        <button class="btn btn-delete" onclick="deleteClass('${id}')" style="padding: 5px 10px; font-size: 0.85rem;">Excluir</button>
                    </div>
                </div>
                <details style="margin-bottom: 10px; cursor: pointer;">
                    <summary style="font-weight: 600; color: var(--primary-color);">Ver Transcrição Completa</summary>
                    <div class="text-box" style="min-height: auto; margin-top: 5px;">${item.transcript}</div>
                </details>
                <details style="cursor: pointer;">
                    <summary style="font-weight: 600; color: var(--success-color);">Ver Anotações/Resumo</summary>
                    <div style="margin-top: 10px;">${item.summary}</div>
                </details>
            `;
            historyList.appendChild(itemElement);
        });
    } catch (error) {
        console.error("Erro ao carregar histórico:", error);
        historyList.innerHTML = '<p class="empty-history-msg">Não foi possível carregar as aulas (' + (error.code || 'erro') + '). Verifique as regras do Firestore.</p>';
    }
}

window.shareClass = function(id, encTranscript, encSummary, date) {
    vibrateDiscrete();
    const transcript = decodeURIComponent(encTranscript);
    const summary = decodeURIComponent(encSummary).replace(/<[^>]*>?/gm, '');
    const shareContent = `📌 *Aula Gravada em ${date}*\n\n📝 *Transcrição:* \n${transcript}\n\n💡 *Resumo:* \n${summary}`;

    if (navigator.share) {
        navigator.share({ title: `Aula Gravada - ${date}`, text: shareContent })
            .catch(err => console.log("Compartilhamento cancelado.", err));
    } else {
        navigator.clipboard.writeText(shareContent);
        showToast("Conteúdo copiado para a área de transferência!");
    }
};

window.deleteClass = async function(id) {
    vibrateDiscrete();
    if(confirm("Apagar o registro desta aula?")) {
        try {
            await deleteDoc(doc(db, "users", currentUser.uid, "classes", id));
            showToast("Aula excluída.");
            renderHistory();
        } catch (error) {
            console.error("Erro ao apagar:", error);
            showToast("Erro ao excluir aula.", "error");
        }
    }
};

// --- TELA DE BOAS-VINDAS ---
const welcomeScreen = document.getElementById('welcome-screen');
const btnWelcome = document.getElementById('btn-welcome');

if (welcomeScreen && btnWelcome) {
    btnWelcome.focus(); // facilita o uso por teclado e leitores de tela

    btnWelcome.addEventListener('click', () => {
        vibrateDiscrete();
        welcomeScreen.classList.add('hide');
        setTimeout(() => welcomeScreen.remove(), 700);
    });
}
