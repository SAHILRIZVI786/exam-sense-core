document.addEventListener('DOMContentLoaded', () => {
    // --- DOM ELEMENTS ---
    const queryInput = document.getElementById('concept-query');
    const searchBtn = document.getElementById('search-btn');
    const suggestionTags = document.querySelectorAll('.suggestion-tag');
    const loader = document.getElementById('loader');
    const resultsCard = document.getElementById('results-card');
    const matchedTopic = document.getElementById('matched-topic');
    const socraticExplanation = document.getElementById('socratic-explanation');
    const socraticQuestionBox = document.getElementById('socratic-question-box');
    const socraticQuestionText = document.getElementById('socratic-question-text');
    
    // Source Drawer
    const toggleSourceBtn = document.getElementById('toggle-source-btn');
    const sourceContent = document.getElementById('source-content');
    const drawerArrow = document.getElementById('drawer-arrow');
    const sourceLesson = document.getElementById('source-lesson');
    const rawStoryText = document.getElementById('raw-story-text');
    
    // Error Card
    const errorCard = document.getElementById('error-card');
    const errorMessage = document.getElementById('error-message');
    
    // History
    const historyList = document.getElementById('history-list');
    const clearHistoryBtn = document.getElementById('clear-history-btn');
    
    // Settings Modal
    const settingsToggle = document.getElementById('settings-toggle');
    const settingsModal = document.getElementById('settings-modal');
    const closeModalBtn = document.getElementById('close-modal-btn');
    const customApiKeyInput = document.getElementById('custom-api-key');
    const clearKeyBtn = document.getElementById('clear-key-btn');
    const saveKeyBtn = document.getElementById('save-key-btn');

    // Limit Modal
    const limitModal = document.getElementById('limit-modal');
    const closeLimitModalBtn = document.getElementById('close-limit-modal-btn');
    const openSettingsFromLimitBtn = document.getElementById('open-settings-from-limit-btn');

    // --- INITIALIZATION ---
    lucide.createIcons();
    loadHistory();
    loadCustomApiKey();

    // --- EVENT LISTENERS ---
    searchBtn.addEventListener('click', performSearch);
    queryInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            performSearch();
        }
    });

    suggestionTags.forEach(tag => {
        tag.addEventListener('click', () => {
            queryInput.value = tag.textContent;
            performSearch();
        });
    });

    // Toggle original source drawer
    toggleSourceBtn.addEventListener('click', () => {
        const isHidden = sourceContent.classList.contains('hidden');
        if (isHidden) {
            sourceContent.classList.remove('hidden');
            drawerArrow.classList.add('open');
        } else {
            sourceContent.classList.add('hidden');
            drawerArrow.classList.remove('open');
        }
    });

    // Clear history
    clearHistoryBtn.addEventListener('click', () => {
        localStorage.removeItem('exam_sense_history');
        loadHistory();
    });

    // Settings Modal
    settingsToggle.addEventListener('click', () => {
        settingsModal.classList.remove('hidden');
    });

    closeModalBtn.addEventListener('click', () => {
        settingsModal.classList.add('hidden');
    });

    settingsModal.addEventListener('click', (e) => {
        if (e.target === settingsModal) {
            settingsModal.classList.add('hidden');
        }
    });

    saveKeyBtn.addEventListener('click', () => {
        const key = customApiKeyInput.value.trim();
        if (key) {
            localStorage.setItem('gemini_api_key', key);
            alert('Custom Gemini API Key saved locally!');
        } else {
            localStorage.removeItem('gemini_api_key');
        }
        settingsModal.classList.add('hidden');
    });

    clearKeyBtn.addEventListener('click', () => {
        customApiKeyInput.value = '';
        localStorage.removeItem('gemini_api_key');
        alert('Custom Gemini API Key cleared.');
        settingsModal.classList.add('hidden');
    });

    // Limit Modal Listeners
    closeLimitModalBtn.addEventListener('click', () => {
        limitModal.classList.add('hidden');
    });

    openSettingsFromLimitBtn.addEventListener('click', () => {
        limitModal.classList.add('hidden');
        settingsModal.classList.remove('hidden');
    });

    // --- CORE LOGIC FUNCTIONS ---
    function checkRateLimit(customKey) {
        if (customKey) return true; // Unrestricted with custom key
        
        const today = new Date().toDateString();
        const lastDate = localStorage.getItem('last_prompt_date');
        let used = parseInt(localStorage.getItem('free_prompts_used') || '0', 10);
        
        if (lastDate !== today) {
            used = 0;
            localStorage.setItem('last_prompt_date', today);
        }
        
        if (used >= 15) {
            limitModal.classList.remove('hidden');
            return false;
        }
        return true;
    }

    function incrementUsage(customKey) {
        if (customKey) return;
        let used = parseInt(localStorage.getItem('free_prompts_used') || '0', 10);
        localStorage.setItem('free_prompts_used', used + 1);
    }

    async function performSearch() {
        const query = queryInput.value.trim();
        if (!query) return;
        
        const customKey = localStorage.getItem('gemini_api_key');
        if (!checkRateLimit(customKey)) return;

        // UI Reset
        resultsCard.classList.add('hidden');
        errorCard.classList.add('hidden');
        loader.classList.remove('hidden');
        searchBtn.disabled = true;

        // Collapse source drawer
        sourceContent.classList.add('hidden');
        drawerArrow.classList.remove('open');

        // Headers
        const headers = {
            'Content-Type': 'application/json'
        };

        if (customKey) {
            headers['X-Gemini-Key'] = customKey;
        }

        try {
            const response = await fetch('/api/query', {
                method: 'POST',
                headers: headers,
                body: JSON.stringify({ query: query })
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || 'Server error. Please check your config.');
            }

            // Save to history
            saveToHistory(query);
            
            // Track usage limit
            incrementUsage(customKey);

            // Populate Results
            matchedTopic.textContent = data.topic || query;
            
            // Format and inject explanation
            socraticExplanation.innerHTML = formatMarkdown(data.explanation);
            
            // Populate reflective question
            if (data.reflective_question) {
                socraticQuestionText.textContent = data.reflective_question;
                socraticQuestionBox.classList.remove('hidden');
            } else {
                socraticQuestionBox.classList.add('hidden');
            }

            // Populate source info
            sourceLesson.innerHTML = `<i class="lucide-book-open"></i> Source Lesson: <strong>${data.source || '3Blue1Brown'}</strong>`;
            rawStoryText.textContent = data.original_text || 'No source content found.';
            
            // Re-render icons inside new elements
            lucide.createIcons();

            // Display Results
            loader.classList.add('hidden');
            resultsCard.classList.remove('hidden');
        } catch (error) {
            loader.classList.add('hidden');
            if (error.message && (error.message.includes('429') || error.message.includes('quota') || error.message.includes('RESOURCE_EXHAUSTED'))) {
                limitModal.classList.remove('hidden');
            } else {
                errorMessage.textContent = error.message || 'Unable to connect to the backend server. Please try again.';
                errorCard.classList.remove('hidden');
            }
            console.error('Retrieval error:', error);
        } finally {
            searchBtn.disabled = false;
        }
    }

    // --- UTILITIES ---
    function formatMarkdown(text) {
        if (!text) return '';
        
        let html = text;
        // Escape HTML
        html = html
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
            
        // Render headers
        html = html.replace(/^### (.*$)/gim, '<h5>$1</h5>');
        html = html.replace(/^## (.*$)/gim, '<h4>$1</h4>');
        html = html.replace(/^# (.*$)/gim, '<h3>$1</h3>');
        
        // Render bold text: **text**
        html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
        
        // Render italics: *text*
        html = html.replace(/\*(.*?)\*/g, '<em>$1</em>');
        
        // Render paragraphs
        html = html.split('\n\n').map(p => {
            p = p.trim();
            if (!p) return '';
            if (p.startsWith('<h') || p.startsWith('<ul') || p.startsWith('<ol') || p.startsWith('<li')) {
                return p;
            }
            return `<p>${p}</p>`;
        }).join('');
        
        return html;
    }

    function saveToHistory(query) {
        let history = JSON.parse(localStorage.getItem('exam_sense_history') || '[]');
        // Remove duplicate if it exists
        history = history.filter(item => item !== query);
        // Add to front
        history.unshift(query);
        // Limit to 5 items
        if (history.length > 5) {
            history.pop();
        }
        localStorage.setItem('exam_sense_history', JSON.stringify(history));
        loadHistory();
    }

    function loadHistory() {
        const history = JSON.parse(localStorage.getItem('exam_sense_history') || '[]');
        historyList.innerHTML = '';

        if (history.length === 0) {
            historyList.classList.add('empty');
            historyList.innerHTML = '<span class="empty-state">No recent queries. Your search history will appear here.</span>';
            clearHistoryBtn.classList.add('hidden');
            return;
        }

        historyList.classList.remove('empty');
        clearHistoryBtn.classList.remove('hidden');

        history.forEach(query => {
            const item = document.createElement('div');
            item.className = 'history-item';
            
            const textSpan = document.createElement('span');
            textSpan.className = 'history-text';
            textSpan.textContent = query;
            
            const arrowIcon = document.createElement('i');
            arrowIcon.setAttribute('data-lucide', 'arrow-right');
            arrowIcon.className = 'history-arrow';
            
            item.appendChild(textSpan);
            item.appendChild(arrowIcon);
            
            item.addEventListener('click', () => {
                queryInput.value = query;
                performSearch();
            });

            historyList.appendChild(item);
        });

        lucide.createIcons();
    }

    function loadCustomApiKey() {
        const key = localStorage.getItem('gemini_api_key');
        if (key) {
            customApiKeyInput.value = key;
        }
    }
});
