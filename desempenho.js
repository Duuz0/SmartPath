(() => {
    const KEYS = {
        sessions: "smartpath-study-sessions",
        performance: "smartpath-performance",
        focus: "smartpath-focus-by-subject"
    };

    const PERFORMANCE_SUBJECTS = ["Matemática", "Linguagens", "Ciências da Natureza", "Ciências Humanas", "Redação"];
    let selectedPeriod = "week";

    const $ = selector => document.querySelector(selector);

    const readJSON = (key, fallback) => {
        try {
            const value = JSON.parse(localStorage.getItem(key) || "");
            return value ?? fallback;
        } catch {
            return fallback;
        }
    };

    const startOfWeek = () => {
        const date = new Date();
        date.setHours(0, 0, 0, 0);
        date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
        return date.getTime();
    };

    const formatTime = seconds => {
        const total = Math.max(0, Math.floor(Number(seconds) || 0));
        const hours = Math.floor(total / 3600);
        const minutes = Math.floor((total % 3600) / 60);
        return `${hours}h ${String(minutes).padStart(2, "0")}min`;
    };

    const formatDate = timestamp => new Intl.DateTimeFormat("pt-BR", {
        dateStyle: "medium",
        timeStyle: "short"
    }).format(new Date(timestamp));

    const escapeHTML = value => String(value).replace(/[&<>'"]/g, character => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;"
    }[character]));

    const getData = () => ({
        sessions: readJSON(KEYS.sessions, []).filter(session => session && session.subject),
        performance: readJSON(KEYS.performance, []).filter(item => item && item.subject),
        focus: readJSON(KEYS.focus, {})
    });

    const filterByPeriod = (items, dateField) => selectedPeriod === "week"
        ? items.filter(item => Number(item[dateField]) >= startOfWeek())
        : items;

    const getPerformanceStats = records => PERFORMANCE_SUBJECTS.map(subject => {
        const items = records.filter(record => record.subject === subject);
        const total = items.reduce((sum, item) => sum + Number(item.total || 0), 0);
        const correct = items.reduce((sum, item) => sum + Number(item.correct || 0), 0);
        return { subject, total, correct, percent: total ? Math.round(correct / total * 100) : null };
    });

    function renderSubjectPerformance(stats) {
        const container = $("#subjectPerformance");
        if (!container) return;

        const hasData = stats.some(item => item.percent !== null);
        container.innerHTML = hasData
            ? stats.map(item => item.percent === null
                ? `<div class="subject-row"><span class="subject-name">${item.subject}</span><div class="subject-bar"><span style="width:0%"></span></div><strong class="subject-score">—</strong><small class="subject-meta">Sem questões registradas</small></div>`
                : `<div class="subject-row"><span class="subject-name">${item.subject}</span><div class="subject-bar"><span style="width:${item.percent}%"></span></div><strong class="subject-score">${item.percent}%</strong><small class="subject-meta">${item.correct} de ${item.total} questões</small></div>`
            ).join("")
            : '<p class="empty-subject">Ainda não há acertos registrados neste período. Resolva exercícios para acompanhar sua proficiência aqui.</p>';
    }

    function renderChart(sessions) {
        const container = $("#weeklyChart");
        if (!container) return;

        const monday = startOfWeek();
        const totals = Array(7).fill(0);
        sessions.forEach(session => {
            const day = Math.floor((Number(session.endedAt) - monday) / 86400000);
            if (day >= 0 && day < 7) totals[day] += Number(session.seconds || 0);
        });

        const maximum = Math.max(...totals, 3600);
        const days = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
        container.innerHTML = days.map((label, index) => {
            const hours = totals[index] / 3600;
            const value = hours ? `${hours.toFixed(hours % 1 ? 1 : 0)}h` : "—";
            const height = totals[index] ? Math.max(4, totals[index] / maximum * 100) : 4;
            return `<div class="chart-day"><span class="chart-value">${value}</span><div class="chart-track"><span class="chart-fill" style="height:${height}%"></span></div><span class="chart-label">${label}</span></div>`;
        }).join("");
    }

    function getCareerSubjects(focus, sessions) {
        const subjects = new Map();

        Object.entries(focus).forEach(([key, item]) => {
            if (!item || !item.title) return;
            subjects.set(key, { key, title: item.title, seconds: Number(item.seconds || 0) });
        });

        sessions.filter(session => session.source !== "auto-focus").forEach(session => {
            const key = `legacy-${session.subject}`;
            const existing = subjects.get(key) || { key, title: session.subject, seconds: 0 };
            existing.seconds += Number(session.seconds || 0);
            subjects.set(key, existing);
        });

        return [...subjects.values()].sort((a, b) => b.seconds - a.seconds);
    }

    function renderCareerHistory(focus, sessions) {
        const subjectsContainer = $("#focusSubjects");
        const status = $("#focusStatus");
        const list = $("#studyHistoryList");
        const count = $("#studyHistoryCount");
        const careerSubjects = getCareerSubjects(focus, sessions);
        const careerSeconds = careerSubjects.reduce((sum, subject) => sum + subject.seconds, 0);
        const orderedSessions = [...sessions].sort((a, b) => Number(b.endedAt) - Number(a.endedAt));

        if (status) {
            const latest = orderedSessions[0];
            status.classList.toggle("is-recorded", Boolean(latest || careerSubjects.length));
            status.lastElementChild.textContent = latest
                ? `Último registro: ${latest.subject} em ${formatDate(latest.endedAt)}.`
                : careerSubjects.length
                    ? "Horas de estudo registradas na sua carreira."
                    : "Nenhuma matéria estudada ainda.";
        }

        if (subjectsContainer) {
            subjectsContainer.innerHTML = careerSubjects.length
                ? careerSubjects.map(subject => `<article class="focus-subject"><span class="focus-subject-name">${escapeHTML(subject.title)}</span><strong class="focus-subject-time">${formatTime(subject.seconds)}</strong></article>`).join("")
                : '<p class="focus-empty">Suas horas por matéria aparecerão aqui quando você abrir um conteúdo em Estudos.</p>';
        }

        if (count) count.textContent = orderedSessions.length ? `${orderedSessions.length} sessões` : "";
        if (list) {
            list.innerHTML = orderedSessions.length
                ? orderedSessions.map(session => `<article class="history-row"><div><span class="history-subject">${escapeHTML(session.subject)}</span><span class="history-date">${formatDate(session.endedAt)}</span></div><strong class="history-duration">${formatTime(session.seconds)}</strong></article>`).join("")
                : '<p class="history-empty">Ainda não há sessões detalhadas. As próximas sessões aparecerão aqui automaticamente.</p>';
        }
    }

    function render() {
        const data = getData();
        const sessions = filterByPeriod(data.sessions, "endedAt");
        const performance = filterByPeriod(data.performance, "createdAt");
        const studiedSeconds = sessions.reduce((sum, session) => sum + Number(session.seconds || 0), 0);
        const stats = getPerformanceStats(performance);
        const answered = stats.filter(item => item.percent !== null);
        const correct = answered.reduce((sum, item) => sum + item.correct, 0);
        const total = answered.reduce((sum, item) => sum + item.total, 0);
        const proficiency = total ? Math.round(correct / total * 100) : null;
        const score = proficiency === null ? null : Math.round(300 + proficiency * 6);
        const best = [...answered].sort((a, b) => b.percent - a.percent)[0];

        $("#studyHours").textContent = formatTime(studiedSeconds);
        $("#studyHoursDetail").textContent = selectedPeriod === "week" ? "nesta semana" : "em todas as sessões";
        $("#chartSummary").textContent = `${formatTime(studiedSeconds)} acumuladas`;
        $("#overallProficiency").textContent = proficiency === null ? "—" : `${proficiency}%`;
        $("#proficiencyDetail").textContent = proficiency === null ? "Aguardando questões respondidas" : `${correct} acertos em ${total} questões`;
        $("#projectedScore").textContent = score ?? "—";
        $("#scoreDescription").textContent = score === null ? "Registre seus acertos para estimar sua nota." : `Projeção com base em ${total} questões respondidas.`;
        $("#insightTitle").textContent = best ? `${best.subject} é seu ponto forte` : "Comece registrando seu progresso";
        $("#insightText").textContent = best ? `Você acertou ${best.percent}% das questões nessa área. Continue o ritmo e revise a matéria com menor proficiência.` : "Resolva exercícios para receber recomendações personalizadas.";

        renderSubjectPerformance(stats);
        renderChart(data.sessions.filter(session => Number(session.endedAt) >= startOfWeek()));
        renderCareerHistory(data.focus, data.sessions);
    }

    document.addEventListener("DOMContentLoaded", () => {
        document.querySelectorAll("[data-route]").forEach(button => {
            button.addEventListener("click", () => { window.location.href = button.dataset.route; });
        });

        document.querySelectorAll(".period-button").forEach(button => {
            button.addEventListener("click", () => {
                selectedPeriod = button.dataset.period;
                document.querySelectorAll(".period-button").forEach(item => item.classList.toggle("is-active", item === button));
                render();
            });
        });

        const toggle = $("#toggleStudyHistory");
        const panel = $("#studyHistoryPanel");
        if (toggle && panel) {
            toggle.addEventListener("click", () => {
                const isOpen = toggle.getAttribute("aria-expanded") === "true";
                toggle.setAttribute("aria-expanded", String(!isOpen));
                toggle.textContent = isOpen ? "Ver histórico completo" : "Ocultar histórico";
                panel.hidden = isOpen;
            });
        }

        render();
    });
})();
