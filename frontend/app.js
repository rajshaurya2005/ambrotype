// System database containing pre-mapped routes and page templates for realistic screenshots.
        const SITE_MOCK_DATABASE = {
            "auxia.io": {
                root: "https://www.auxia.io",
                pages: [
                    { path: "/", order: "01_index.png", title: "Journeys that drive results — AI-native Optimization Platform" },
                    { path: "/about", order: "02_about.png", title: "Behind the platform — Our Mission & Executive Team" },
                    { path: "/documentation", order: "03_documentation.png", title: "API Integrations & Integration Reference Logs" },
                    { path: "/blog", order: "04_blog.png", title: "Next-gen design patterns & AI decisions blog" },
                    { path: "/request-a-demo", order: "05_request_a_demo.png", title: "Reserve your spot - Enterprise Onboarding Queue" },
                    { path: "/jp", order: "06_jp.png", title: "Auxia AI 日本語翻訳版プラットフォーム" }
                ],
                themeColor: "#0F52FF",
                secondaryColor: "#FFA500"
            },
            "stripe.com": {
                root: "https://stripe.com",
                pages: [
                    { path: "/", order: "01_index.png", title: "Financial infrastructure for the internet" },
                    { path: "/payments", order: "02_payments.png", title: "Accept payments & trace conversions globally" },
                    { path: "/billing", order: "03_billing.png", title: "Subscription management & automated invoicing cycles" },
                    { path: "/connect", order: "04_connect.png", title: "Platform payments & multiparty onboarding protocols" },
                    { path: "/pricing", order: "05_pricing.png", title: "No hidden charges — Integrated Pricing plans" }
                ],
                themeColor: "#635BFF",
                secondaryColor: "#00D4B2"
            },
            "airbnb.com": {
                root: "https://www.airbnb.com",
                pages: [
                    { path: "/", order: "01_index.png", title: "Find homes, experiences & unique destinations globally" },
                    { path: "/host/homes", order: "02_host_homes.png", title: "Open your doors to the world — Airbnb Hosting Specs" },
                    { path: "/experiences", order: "03_experiences.png", title: "Unforgettable activities hosted by local experts" },
                    { path: "/help", order: "04_help.png", title: "Help center, custom guides & safety rules dashboard" }
                ],
                themeColor: "#FF385C",
                secondaryColor: "#000000"
            },
            // Fallback generator database if the user enters any random URL
            "generic": {
                root: "",
                pages: [
                    { path: "/", order: "01_index.png", title: "Home page - Audited layout system" },
                    { path: "/features", order: "02_features.png", title: "Platform features & visual details" },
                    { path: "/pricing", order: "03_pricing.png", title: "Pricing matrices & plans" },
                    { path: "/about-us", order: "04_about_us.png", title: "Corporate mission & team outlines" },
                    { path: "/contact", order: "05_contact.png", title: "Get in touch with customer desks" }
                ],
                themeColor: "#0F52FF",
                secondaryColor: "#FFA500"
            }
        };

        // Client State Variable
        let activeSession = {
            targetUrl: "",
            cleanDomain: "",
            scope: "all",
            jobId: null,
            discoveredUrls: [],
            selectedUrls: [],
            capturedImages: [], // Holds canvas generated image objects {filename, url, format, path}
            isSimulated: false, // Updated on load
        };

        function toggleSimulationMode() {
            activeSession.isSimulated = !activeSession.isSimulated;
            updateModeBadge();
            showToast("Simulation Mode toggled to: " + (activeSession.isSimulated ? "ON" : "OFF (Local API Server)"), "info");
        }

        function updateModeBadge() {
            const badge = document.getElementById('integration-mode-badge');
            const btn = document.getElementById('toggle-sim-mode-btn');
            if (!badge || !btn) return;
            if (activeSession.isSimulated) {
                badge.className = "px-3 py-1 rounded-full text-[10px] font-mono font-bold tracking-wider uppercase bg-amber-100 text-amber-800 border border-amber-200";
                badge.textContent = "Simulated Showcase Mode";
                btn.textContent = "Force Real API";
                btn.className = "px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-brand-blue/10 hover:bg-brand-blue/20 text-brand-blue border border-brand-blue/20 transition-colors";
            } else {
                badge.className = "px-3 py-1 rounded-full text-[10px] font-mono font-bold tracking-wider uppercase bg-emerald-100 text-emerald-800 border border-emerald-200";
                badge.textContent = "Local Server (Active Backend)";
                btn.textContent = "Force Simulation";
                btn.className = "px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-stone-100 hover:bg-stone-200 text-brand-stone border border-brand-border transition-colors";
            }
        }

        // Hash router
        window.addEventListener('hashchange', handleHashRouting);
        window.addEventListener('load', () => {
            // Set default hash
            if (!window.location.hash) {
                window.location.hash = '#home';
            } else {
                handleHashRouting();
            }

            // Auto-detect backend connection
            const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
            activeSession.isSimulated = !isLocal;
            updateModeBadge();
        });

        function handleHashRouting() {
            const hash = window.location.hash || '#home';
            const views = ['view-home', 'view-workspace', 'view-privacy'];

            // Hide all panels
            views.forEach(id => {
                const p = document.getElementById(id);
                if (p) p.classList.add('hidden');
            });

            // Show active panel based on hash route
            if (hash.startsWith('#home')) {
                document.getElementById('view-home').classList.remove('hidden');
            } else if (hash.startsWith('#workspace')) {
                document.getElementById('view-workspace').classList.remove('hidden');
                // If they navigate back, don't auto reset but stay on active phase state
            } else if (hash.startsWith('#privacy')) {
                document.getElementById('view-privacy').classList.remove('hidden');
            }

            // Scroll to top
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }

        // Custom helper to scroll to sections on homepage
        function scrollToSection(id) {
            const el = document.getElementById(id);
            if (el) {
                el.scrollIntoView({ behavior: 'smooth' });
            }
        }

        // Pre-fill links helper
        function fillDemoUrl(domain) {
            document.getElementById('target-url-input').value = "https://" + domain;
            showToast("Demo URL set to https://" + domain, "info");
        }

        // FAQ Accordion mechanism
        function toggleFaq(button) {
            const content = button.nextElementSibling;
            const icon = button.querySelector('.faq-icon');

            if (content.classList.contains('hidden')) {
                content.classList.remove('hidden');
                icon.textContent = '−';
                button.classList.add('bg-brand-cream/20');
            } else {
                content.classList.add('hidden');
                icon.textContent = '+';
                button.classList.remove('bg-brand-cream/20');
            }
        }

        // ====== SCROLL-TRIGGERED REVEAL ANIMATIONS ======
        const revealObserver = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('visible');
                    revealObserver.unobserve(entry.target);
                }
            });
        }, { threshold: 0.1, rootMargin: '0px 0px -40px 0px' });

        document.querySelectorAll('.reveal').forEach(el => revealObserver.observe(el));

        // ====== ANIMATED STAT COUNTERS ======
        const counterObserver = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    const el = entry.target;
                    const target = parseInt(el.dataset.target) || 0;
                    const duration = 1800;
                    const start = performance.now();
                    const animate = (now) => {
                        const elapsed = now - start;
                        const progress = Math.min(elapsed / duration, 1);
                        const eased = 1 - Math.pow(1 - progress, 3);
                        el.textContent = Math.floor(eased * target).toLocaleString();
                        if (progress < 1) requestAnimationFrame(animate);
                        else el.textContent = target.toLocaleString();
                    };
                    requestAnimationFrame(animate);
                    counterObserver.unobserve(el);
                }
            });
        }, { threshold: 0.3 });

        document.querySelectorAll('.stat-number[data-target]').forEach(el => counterObserver.observe(el));

        // ====== SMOOTH SCROLL TO SECTION ======
        function scrollToSection(sectionId) {
            // Ensure we're on the home view first
            if (window.location.hash !== '#home' && window.location.hash !== '') {
                window.location.hash = '#home';
                setTimeout(() => {
                    const section = document.getElementById(sectionId);
                    if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 150);
            } else {
                const section = document.getElementById(sectionId);
                if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        }

        // ====== TIMELINE ARROW HIGHLIGHT ON CARD HOVER ======
        document.querySelectorAll('.timeline-card').forEach(card => {
            card.addEventListener('mouseenter', () => {
                const stepWrap = card.closest('.flex-1');
                if (!stepWrap) return;
                // Light up arrow BEFORE this step
                const prevSibling = stepWrap.previousElementSibling;
                if (prevSibling && prevSibling.querySelector('.timeline-arrow')) {
                    prevSibling.querySelector('.timeline-arrow svg').style.color = '#0F52FF';
                    prevSibling.querySelector('.timeline-arrow svg').style.opacity = '1';
                    prevSibling.querySelector('.timeline-arrow svg').style.animation = 'none';
                    prevSibling.querySelector('.timeline-arrow svg').style.transform = 'translateX(4px)';
                }
                // Light up arrow AFTER this step
                const nextSibling = stepWrap.nextElementSibling;
                if (nextSibling && nextSibling.querySelector('.timeline-arrow')) {
                    nextSibling.querySelector('.timeline-arrow svg').style.color = '#0F52FF';
                    nextSibling.querySelector('.timeline-arrow svg').style.opacity = '1';
                    nextSibling.querySelector('.timeline-arrow svg').style.animation = 'none';
                    nextSibling.querySelector('.timeline-arrow svg').style.transform = 'translateX(4px)';
                }
            });
            card.addEventListener('mouseleave', () => {
                const stepWrap = card.closest('.flex-1');
                if (!stepWrap) return;
                const prevSibling = stepWrap.previousElementSibling;
                if (prevSibling && prevSibling.querySelector('.timeline-arrow svg')) {
                    const svg = prevSibling.querySelector('.timeline-arrow svg');
                    svg.style.color = ''; svg.style.opacity = ''; svg.style.animation = ''; svg.style.transform = '';
                }
                const nextSibling = stepWrap.nextElementSibling;
                if (nextSibling && nextSibling.querySelector('.timeline-arrow svg')) {
                    const svg = nextSibling.querySelector('.timeline-arrow svg');
                    svg.style.color = ''; svg.style.opacity = ''; svg.style.animation = ''; svg.style.transform = '';
                }
            });
        });

        // Helper: Toast alerts (replaces browser alerts for iFrame safety)
        function showToast(message, type = "info") {
            const container = document.getElementById('toast-container');
            const toast = document.createElement('div');

            let border = "border-brand-blue";
            let bg = "bg-white";
            let text = "text-brand-charcoal";
            if (type === "success") { border = "border-emerald-500"; }
            if (type === "error") { border = "border-rose-500"; }

            toast.className = `p-4 rounded-xl border-l-4 shadow-lg ${bg} ${text} ${border} transition-all duration-300 transform translate-y-2 opacity-0 flex items-start gap-3 text-xs font-mono`;
            toast.innerHTML = `
        <div class="flex-grow">
          <p class="font-bold uppercase tracking-wider">${type.toUpperCase()}</p>
          <p class="mt-0.5 text-brand-stone">${message}</p>
        </div>
        <button onclick="this.parentElement.remove()" class="text-stone-300 hover:text-brand-charcoal transition-colors"><i class="fa-solid fa-xmark text-sm"></i></button>
      `;

            container.appendChild(toast);

            // Animate entry
            setTimeout(() => {
                toast.classList.remove('opacity-0', 'translate-y-2');
            }, 50);

            // Auto destroy
            setTimeout(() => {
                toast.classList.add('opacity-0', 'translate-y-2');
                setTimeout(() => toast.remove(), 300);
            }, 5000);
        }

        // Transition Workspace Phase screens
        function switchWorkspacePhase(phaseNum) {
            // Hide all containers
            document.getElementById('phase-1-container').classList.add('hidden');
            document.getElementById('phase-2-container').classList.add('hidden');
            document.getElementById('phase-3-container').classList.add('hidden');
            document.getElementById('phase-4-container').classList.add('hidden');
            document.getElementById('phase-5-container').classList.add('hidden');

            // Show targeted container
            document.getElementById(`phase-${phaseNum}-container`).classList.remove('hidden');

            // Update step header badges
            for (let i = 1; i <= 5; i++) {
                const badge = document.getElementById(`step-badge-${i}`);
                if (i < phaseNum) {
                    badge.className = "px-2.5 py-1 rounded bg-emerald-100 text-emerald-800 font-bold";
                } else if (i === phaseNum) {
                    badge.className = "px-2.5 py-1 rounded bg-brand-blue text-white font-bold shadow-glow";
                } else {
                    badge.className = "px-2.5 py-1 rounded bg-stone-100 text-stone-400";
                }
            }
        }

        // URL cleaning helper to match slug specifications
        function cleanTargetInput(input) {
            let url = input.trim();
            if (!url) return "";

            // Ensure https protocol prefix exists
            if (!url.startsWith('http://') && !url.startsWith('https://')) {
                url = 'https://' + url;
            }
            return url;
        }

        // Slugification implementation from section 4.1 in standard JS
        function slugifyPath(path, orderPrefix = "") {
            // Strip edge slashes
            let clean = path.replace(/^\/+/g, '').replace(/\/+$/g, '');
            if (clean === "") {
                clean = "index";
            }

            // Replace non-alphanumeric with underscores
            clean = clean.replace(/[^a-zA-Z0-9]/g, '_');

            // Collapse consecutive underscores
            clean = clean.replace(/_+/g, '_');

            // Truncate to 60 chars max
            clean = clean.substring(0, 60);

            return `${orderPrefix}_${clean}.png`;
        }

        // ================= STEP WORKFLOW EXECUTIONS =================

        // STEP 1: CONFIG -> INITIATE BFS SCAN
        async function startScraperPhase() {
            const rawInput = document.getElementById('target-url-input').value;
            if (!rawInput) {
                showToast("Please supply a valid URL to proceed.", "error");
                return;
            }

            const fullUrl = cleanTargetInput(rawInput);
            let domain = "";
            try {
                const pUrl = new URL(fullUrl);
                domain = pUrl.hostname.replace('www.', '');
            } catch (e) {
                showToast("Malformed URL format. Ensure protocol is standard.", "error");
                return;
            }

            // Initialize State
            activeSession.targetUrl = fullUrl;
            activeSession.cleanDomain = domain;
            activeSession.scope = document.querySelector('input[name="scope-selector"]:checked').value;
            activeSession.discoveredUrls = [];
            activeSession.selectedUrls = [];

            // Switch to live scan visualization view
            switchWorkspacePhase(2);

            const logFeed = document.getElementById('live-scanning-log-feed');

            if (activeSession.isSimulated) {
                activeSession.jobId = crypto.randomUUID();
                // Clear logs
                logFeed.innerHTML = `
            <div class="text-stone-400">// Starting async Discovery thread in SIMULATION Mode</div>
            <div class="text-stone-400">// Handshake resolved. Job ID: ${activeSession.jobId}</div>
            <div class="text-white">&gt; selenium --headless --root-url="${fullUrl}"</div>
          `;

                // Decide sitemap data context
                const siteConfig = SITE_MOCK_DATABASE[domain] || {
                    root: fullUrl,
                    pages: SITE_MOCK_DATABASE.generic.pages.map(p => ({
                        path: p.path,
                        order: p.order,
                        title: `Layout System - ${p.path === '/' ? 'Index' : p.path.substring(1)}`
                    })),
                    themeColor: "#0F52FF",
                    secondaryColor: "#FFA500"
                };

                // Determine the crawl speed/pages based on scopes chosen
                let maxPages = siteConfig.pages.length;
                if (activeSession.scope === 'single') {
                    maxPages = 1; // Limit immediately to index route
                } else if (activeSession.scope === 'top50') {
                    maxPages = Math.min(50, siteConfig.pages.length);
                }

                let currentIndex = 0;

                // Recursive mock status logs fetching
                const crawlInterval = setInterval(() => {
                    if (currentIndex < maxPages) {
                        const targetPage = siteConfig.pages[currentIndex];
                        const fullPathUrl = siteConfig.root + targetPage.path;

                        activeSession.discoveredUrls.push(fullPathUrl);

                        // Log output matching GET /api/discover/{job_id} payloads
                        logFeed.innerHTML += `
                <div class="text-emerald-400 mt-1">&gt; HTTP GET 200 - MAPPED URL NODE: ${fullPathUrl}</div>
                <div class="text-stone-400 text-[10px] pl-3">↳ Order: ${targetPage.order} | Title: "${targetPage.title}"</div>
              `;

                        // Keep scrolling to latest log
                        logFeed.scrollTop = logFeed.scrollHeight;

                        // Update metrics counters
                        document.getElementById('live-discovered-counter').textContent = activeSession.discoveredUrls.length;

                        currentIndex++;
                    } else {
                        clearInterval(crawlInterval);
                        logFeed.innerHTML += `
                <div class="text-blue-400 font-bold mt-3"><i class="fa-solid fa-circle-check text-blue-400 mr-1.5 animate-pulse"></i> sitemap discovery complete. Moving to target checklist filter...</div>
              `;
                        logFeed.scrollTop = logFeed.scrollHeight;

                        // Hold screen slightly then transition to target checklist picker
                        setTimeout(() => {
                            buildChecklistUI();
                            switchWorkspacePhase(3);
                        }, 1500);
                    }
                }, 700);
            } else {
                // REAL API MODE
                logFeed.innerHTML = `
            <div class="text-stone-400">// Handshaking with local Python FastAPI crawler backend...</div>
          `;
                try {
                    const formData = new FormData();
                    formData.append('url', fullUrl);
                    formData.append('scope', activeSession.scope);

                    const response = await fetch('/api/discover', {
                        method: 'POST',
                        body: formData
                    });

                    if (!response.ok) throw new Error("Backend server error status: " + response.status);

                    const data = await response.json();
                    activeSession.jobId = data.job_id;

                    logFeed.innerHTML += `
              <div class="text-stone-400">// Async crawler job initialized. Job ID: ${activeSession.jobId}</div>
              <div class="text-white">&gt; polling /api/discover/${activeSession.jobId} every 1.2s...</div>
            `;
                    logFeed.scrollTop = logFeed.scrollHeight;

                    let printedUrlsCount = 0;
                    const pollInterval = setInterval(async () => {
                        try {
                            const pollRes = await fetch(`/api/discover/${activeSession.jobId}`);
                            if (!pollRes.ok) throw new Error("Polling error: " + pollRes.status);

                            const job = await pollRes.json();

                            // Print new URLs differentially
                            if (job.urls && job.urls.length > printedUrlsCount) {
                                for (let i = printedUrlsCount; i < job.urls.length; i++) {
                                    const pathUrl = job.urls[i];
                                    logFeed.innerHTML += `
                        <div class="text-emerald-400 mt-1">&gt; HTTP GET 200 - DISCOVERED: ${pathUrl}</div>
                        <div class="text-stone-400 text-[10px] pl-3">↳ Node index: ${i + 1} | BFS search queue active</div>
                      `;
                                }
                                printedUrlsCount = job.urls.length;
                                logFeed.scrollTop = logFeed.scrollHeight;
                            }

                            // Update count on dashboard
                            document.getElementById('live-discovered-counter').textContent = job.urls ? job.urls.length : 0;
                            activeSession.discoveredUrls = job.urls || [];

                            if (job.status === "done") {
                                clearInterval(pollInterval);
                                logFeed.innerHTML += `
                    <div class="text-emerald-400 font-bold mt-3"><i class="fa-solid fa-circle-check text-emerald-400 mr-1.5"></i> Crawling completed successfully! Discovered ${activeSession.discoveredUrls.length} pages.</div>
                  `;
                                logFeed.scrollTop = logFeed.scrollHeight;
                                setTimeout(() => {
                                    buildChecklistUI();
                                    switchWorkspacePhase(3);
                                }, 1500);
                            } else if (job.status === "error") {
                                clearInterval(pollInterval);
                                logFeed.innerHTML += `
                    <div class="text-rose-500 font-bold mt-3"><i class="fa-solid fa-circle-xmark text-rose-500 mr-1.5 animate-bounce"></i> Crawling terminated with error: ${job.message}</div>
                  `;
                                logFeed.scrollTop = logFeed.scrollHeight;
                                showToast("Crawl job failed: " + job.message, "error");
                            }
                        } catch (err) {
                            clearInterval(pollInterval);
                            logFeed.innerHTML += `
                  <div class="text-rose-500 font-bold mt-3"><i class="fa-solid fa-circle-xmark text-rose-500 mr-1.5 animate-pulse"></i> Connection lost: ${err.message}</div>
                `;
                            logFeed.scrollTop = logFeed.scrollHeight;
                            showToast("Error communicating with crawler API.", "error");
                        }
                    }, 1200);

                } catch (err) {
                    logFeed.innerHTML += `
              <div class="text-rose-500 font-bold mt-3"><i class="fa-solid fa-triangle-exclamation text-rose-500 mr-1.5 animate-pulse"></i> Handshake failed: ${err.message}</div>
              <div class="text-stone-400 mt-1">Please ensure Python API server is running on localhost:8000.</div>
            `;
                    logFeed.scrollTop = logFeed.scrollHeight;
                    showToast("Failed to connect to FastAPI crawler.", "error");
                }
            }
        }

        // STEP 3: CONSTRUCT SITEMAP CHECKLIST UI
        function buildChecklistUI() {
            const container = document.getElementById('checklist-wrapper');
            container.innerHTML = "";

            const cleanDomain = activeSession.cleanDomain;
            const siteConfig = SITE_MOCK_DATABASE[cleanDomain] || SITE_MOCK_DATABASE.generic;

            activeSession.discoveredUrls.forEach((url, index) => {
                const relativePath = url.replace(siteConfig.root, '') || "/";
                const prefixIndex = String(index + 1).padStart(2, '0');
                const deterministicFilename = slugifyPath(relativePath, prefixIndex);

                const card = document.createElement('div');
                card.className = "checklist-item-row p-3.5 bg-brand-cream/30 hover:bg-brand-cream/70 rounded-xl border border-brand-border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 transition-all duration-150 cursor-pointer";
                card.setAttribute('onclick', `toggleChecklistRow(this)`);

                card.innerHTML = `
          <div class="flex items-center gap-3">
            <input type="checkbox" checked value="${url}" data-original-index="${index}" class="row-checkbox w-4.5 h-4.5 text-brand-blue rounded border-brand-border focus:ring-brand-blue" onclick="event.stopPropagation(); updateChecklistMetrics();">
            <div class="flex flex-col">
              <span class="text-xs font-mono font-medium text-brand-charcoal truncate max-w-lg">${url}</span>
              <span class="text-[10px] text-brand-stone mt-0.5">Sitemap link node ready</span>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <span class="predicted-filename-label text-[10px] font-mono text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded border border-emerald-100">
              ${deterministicFilename}
            </span>
          </div>
        `;

                container.appendChild(card);
            });

            updateChecklistMetrics();
        }

        function toggleChecklistRow(rowElement) {
            const checkbox = rowElement.querySelector('.row-checkbox');
            checkbox.checked = !checkbox.checked;
            updateChecklistMetrics();
        }

        function toggleChecklistAll(status) {
            const checkboxes = document.querySelectorAll('.row-checkbox');
            checkboxes.forEach(cb => cb.checked = status);
            updateChecklistMetrics();
        }

        // Dynamically recompute order sequences based only on active/checked checkboxes
        function updateChecklistMetrics() {
            const checkedBoxes = document.querySelectorAll('.row-checkbox:checked');
            const totalCount = checkedBoxes.length;
            document.getElementById('selected-badge-count').textContent = `${totalCount} target paths selected`;

            // Recompute zero-padded filenames in checklist UI live to reflect active positions
            const allCheckboxes = document.querySelectorAll('.row-checkbox');
            let activeIndex = 1;
            allCheckboxes.forEach(cb => {
                const row = cb.closest('.checklist-item-row');
                const label = row.querySelector('.predicted-filename-label');
                const url = cb.value;

                // Extract path component for slugifier
                let pathSegment = "/";
                try {
                    pathSegment = new URL(url).pathname;
                } catch (e) { }

                if (cb.checked) {
                    const prefix = String(activeIndex).padStart(2, '0');
                    const realSlug = slugifyPath(pathSegment, prefix);
                    label.textContent = realSlug;
                    cb.setAttribute('data-filename', realSlug);
                    activeIndex++;
                    row.classList.remove('opacity-45');
                } else {
                    label.textContent = "(Excluded from audit)";
                    cb.removeAttribute('data-filename');
                    row.classList.add('opacity-45');
                }
            });
        }

        // STEP 4: START SCREENSHOT RENDER ENGINE
        async function executeCapturePipeline() {
            const checkedBoxes = document.querySelectorAll('.row-checkbox:checked');
            if (checkedBoxes.length === 0) {
                showToast("Please select at least 1 path targets to render.", "error");
                return;
            }

            // Populate selected target paths inside state
            activeSession.selectedUrls = [];
            checkedBoxes.forEach(cb => {
                activeSession.selectedUrls.push({
                    url: cb.value,
                    filename: cb.getAttribute('data-filename')
                });
            });

            // Reset captures
            activeSession.capturedImages = [];

            // Transition to progress view
            switchWorkspacePhase(4);

            if (activeSession.isSimulated) {
                simulateCaptureProgress();
            } else {
                const logFeed = document.getElementById('capture-live-log-feed');
                logFeed.innerHTML = `
            <div class="text-stone-400">// Handshaking capture request with local Python FastAPI server...</div>
          `;

                try {
                    const urlsArray = activeSession.selectedUrls.map(u => u.url);
                    const response = await fetch('/api/capture', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({ urls: urlsArray })
                    });

                    if (!response.ok) throw new Error("Capture server error: " + response.status);

                    const data = await response.json();
                    activeSession.jobId = data.job_id;

                    logFeed.innerHTML += `
              <div class="text-stone-400">// Spawning parallel Selenium browser workers on background. Job: ${activeSession.jobId}</div>
              <div class="text-white">&gt; polling capture /api/status/${activeSession.jobId}...</div>
            `;
                    logFeed.scrollTop = logFeed.scrollHeight;

                    // Poll status
                    const pollInterval = setInterval(async () => {
                        try {
                            const statusRes = await fetch(`/api/status/${activeSession.jobId}`);
                            if (!statusRes.ok) throw new Error("Status query failed: " + statusRes.status);

                            const job = await statusRes.json();

                            document.getElementById('capture-current-rendering-url').textContent = job.current_url || "Waking worker...";
                            document.getElementById('capture-progress-text').textContent = `${job.current} of ${job.total} pages complete`;

                            const percentage = job.total ? (job.current / job.total) * 100 : 0;
                            document.getElementById('capture-progress-bar-indicator').style.width = `${percentage}%`;

                            logFeed.innerHTML += `
                  <div class="text-white mt-1">&gt; worker_status: ${job.message}</div>
                  <div class="text-stone-400 text-[10px]">↳ Target: ${job.current_url || 'N/A'}</div>
                `;
                            logFeed.scrollTop = logFeed.scrollHeight;

                            if (job.status === "done") {
                                clearInterval(pollInterval);
                                showToast("Bulk screenshot rendering complete!", "success");

                                // Fetch final captured images list
                                const imgListRes = await fetch(`/api/images/${activeSession.jobId}`);
                                const imgListData = await imgListRes.json();

                                activeSession.capturedImages = imgListData.images.map((filename, idx) => {
                                    const matchedUrl = activeSession.selectedUrls[idx] ? activeSession.selectedUrls[idx].url : activeSession.targetUrl;
                                    return {
                                        filename: filename,
                                        path: matchedUrl,
                                        dataUrl: `/api/image/${activeSession.jobId}/${filename}` // Point to actual backend image response!
                                    };
                                });

                                setTimeout(() => {
                                    renderResultsGallery();
                                    switchWorkspacePhase(5);
                                }, 1000);

                            } else if (job.status === "error") {
                                clearInterval(pollInterval);
                                logFeed.innerHTML += `
                    <div class="text-rose-500 font-bold mt-3"><i class="fa-solid fa-circle-xmark text-rose-500 mr-1.5 animate-bounce"></i> Capture error: ${job.message}</div>
                  `;
                                logFeed.scrollTop = logFeed.scrollHeight;
                                showToast("Capture pipeline failed: " + job.message, "error");
                            }
                        } catch (err) {
                            clearInterval(pollInterval);
                            logFeed.innerHTML += `
                  <div class="text-rose-500 font-bold mt-3"><i class="fa-solid fa-circle-xmark text-rose-500 mr-1.5 animate-pulse"></i> Capture server connection error: ${err.message}</div>
                `;
                            logFeed.scrollTop = logFeed.scrollHeight;
                            showToast("Failed to poll capture status.", "error");
                        }
                    }, 1200);

                } catch (err) {
                    logFeed.innerHTML += `
              <div class="text-rose-500 font-bold mt-3"><i class="fa-solid fa-triangle-exclamation text-rose-500 mr-1.5 animate-pulse"></i> Handshake failed: ${err.message}</div>
              <div class="text-stone-400 mt-1">Please verify backend server status on localhost:8000.</div>
            `;
                    logFeed.scrollTop = logFeed.scrollHeight;
                    showToast("Failed to trigger screenshot capture.", "error");
                }
            }
        }

        // SIMULATED HEADLESS CHROMEDRIVER RENDERING LOOP
        function simulateCaptureProgress() {
            const total = activeSession.selectedUrls.length;
            let current = 0;

            const logFeed = document.getElementById('capture-live-log-feed');
            logFeed.innerHTML = `
        <div class="text-stone-400">// Handshake POST /api/capture acknowledged.</div>
        <div class="text-stone-400">// Spawning parallel Selenium browser workers.</div>
      `;

            function triggerNextRender() {
                if (current < total) {
                    const target = activeSession.selectedUrls[current];

                    // Update visual titles
                    document.getElementById('capture-current-rendering-url').textContent = target.url;
                    document.getElementById('capture-progress-text').textContent = `${current + 1} of ${total} pages complete`;

                    const percentage = ((current + 1) / total) * 100;
                    document.getElementById('capture-progress-bar-indicator').style.width = `${percentage}%`;

                    // Inject detailed worker scrolling triggers
                    logFeed.innerHTML += `
            <div class="text-white mt-1">&gt; worker#4.load_url("${target.url}")</div>
            <div class="text-stone-400">↳ scrollHeight identified: 3120px. Simulating swipe triggers...</div>
          `;
                    logFeed.scrollTop = logFeed.scrollHeight;

                    // Perform Canvas image generation on the fly so users get ACTUAL beautiful high fidelity mock screenshot assets!
                    generateFidelityMockImage(target.url, target.filename, (dataUrl) => {
                        activeSession.capturedImages.push({
                            filename: target.filename,
                            path: target.url,
                            dataUrl: dataUrl
                        });

                        // Simulate delayed rendering times
                        setTimeout(() => {
                            logFeed.innerHTML += `
                <div class="text-emerald-400">↳ <i class="fa-solid fa-circle-check text-emerald-400 mr-1"></i> Render complete. File written to sandbox storage folder: ${target.filename}</div>
              `;
                            logFeed.scrollTop = logFeed.scrollHeight;

                            current++;
                            triggerNextRender();
                        }, 1200);

                    });

                } else {
                    // Finished rendering sequence
                    showToast("Bulk visual capture engine completed successfully!", "success");
                    setTimeout(() => {
                        renderResultsGallery();
                        switchWorkspacePhase(5);
                    }, 1000);
                }
            }

            triggerNextRender();
        }

        // PIXEL PERFECT DYNAMIC CANVAS IMAGE CREATION
        // Generates genuine high fidelity visual preview cards with colors matching target domains (Auxia / Stripe etc.)
        function generateFidelityMockImage(url, filename, callback) {
            const canvas = document.createElement('canvas');
            canvas.width = 1280;
            canvas.height = 960;
            const ctx = canvas.getContext('2d');

            // Detect Domain colors
            const domain = activeSession.cleanDomain;
            const siteConfig = SITE_MOCK_DATABASE[domain] || SITE_MOCK_DATABASE.generic;

            const themeColor = siteConfig.themeColor || "#0F52FF";
            const secondaryColor = siteConfig.secondaryColor || "#FFA500";

            // 1. Fill base cream background (Auxia aesthetic)
            ctx.fillStyle = "#F7F6F0";
            ctx.fillRect(0, 0, 1280, 960);

            // 2. Add soft visual meshes/gradients
            const grad = ctx.createRadialGradient(200, 200, 50, 400, 400, 800);
            grad.addColorStop(0, themeColor + "15"); // 15% opacity theme color
            grad.addColorStop(1, "#F7F6F0");
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, 1280, 960);

            // 3. Draw premium responsive visual mock browser nav-bar
            ctx.fillStyle = "#FFFFFF";
            ctx.fillRect(0, 0, 1280, 80);
            ctx.strokeStyle = "#E8E5DC";
            ctx.lineWidth = 1.5;
            ctx.strokeRect(0, 0, 1280, 80);

            // Browser circle bullets
            ctx.fillStyle = "#FF5F56";
            ctx.beginPath(); ctx.arc(30, 40, 6, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = "#FFBD2E";
            ctx.beginPath(); ctx.arc(50, 40, 6, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = "#27C93F";
            ctx.beginPath(); ctx.arc(70, 40, 6, 0, Math.PI * 2); ctx.fill();

            // Input URL address bar shadow box
            ctx.fillStyle = "#F1EFE8";
            ctx.beginPath();
            ctx.roundRect(140, 20, 1000, 40, 8);
            ctx.fill();

            // Draw a high-fidelity vector padlock on the mock address bar
            const px = 160;
            const py = 33;
            ctx.strokeStyle = "#10b981"; // emerald-500
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.arc(px + 4, py + 4, 3.5, Math.PI, 0);
            ctx.stroke();
            ctx.fillStyle = "#10b981";
            ctx.fillRect(px, py + 4, 8, 7);

            ctx.font = "14px monospace";
            ctx.fillStyle = "#5E5A54";
            ctx.fillText(url, 176, 45);

            // 4. Draw layout grids simulating structured visual assets
            // Draw Hero Section Title block
            ctx.font = "bold 56px sans-serif";
            ctx.fillStyle = "#111111";
            ctx.fillText("Automating layout audits.", 100, 220);
            ctx.fillText("High Fidelity Visual Engine.", 100, 290);

            // Accent color block representing active design highlights
            ctx.fillStyle = themeColor;
            ctx.fillRect(100, 320, 120, 8);

            // Fake body paragraphs
            ctx.font = "20px sans-serif";
            ctx.fillStyle = "#5E5A54";
            ctx.fillText("This preview simulates pixel accuracy of headless Chromium snapshots.", 100, 380);
            ctx.fillText("All media, dynamic styles, and container margins rendered reliably.", 100, 415);

            // Interactive components / Charts mockup on canvas
            ctx.fillStyle = "#FFFFFF";
            ctx.beginPath();
            ctx.roundRect(100, 480, 500, 360, 16);
            ctx.fill();
            ctx.strokeRect(100, 480, 500, 360);

            // Mini details on card
            ctx.fillStyle = themeColor + "10";
            ctx.fillRect(130, 510, 440, 120);

            ctx.font = "bold 20px sans-serif";
            ctx.fillStyle = "#111111";
            ctx.fillText("Dynamic Flow Timeline Node", 150, 560);
            ctx.font = "14px monospace";
            ctx.fillStyle = themeColor;
            ctx.fillText("STATE: resolved_layout", 150, 590);

            // Fake chart elements
            ctx.strokeStyle = themeColor;
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(130, 800);
            ctx.bezierCurveTo(240, 700, 360, 780, 440, 680);
            ctx.stroke();

            // Secondary panel mockup card
            ctx.fillStyle = "#111111";
            ctx.beginPath();
            ctx.roundRect(640, 480, 540, 360, 16);
            ctx.fill();

            ctx.fillStyle = "#FFFFFF";
            ctx.font = "bold 24px sans-serif";
            ctx.fillText("Sitemap Integrity Report", 680, 540);

            ctx.font = "14px monospace";
            ctx.fillStyle = "#00FF66";
            ctx.fillText("[OK] SSL connection verified", 680, 590);
            ctx.fillText("[OK] All visual nodes active", 680, 620);
            ctx.fillStyle = "#FFFFFF";
            ctx.fillText(`Filename Slug: ${filename}`, 680, 720);

            // Callback passing fully built base64 PNG dataUrl
            setTimeout(() => {
                callback(canvas.toDataURL('image/png'));
            }, 50);
        }

        // STEP 5: OUTPUT & GALLERY RENDER
        function renderResultsGallery() {
            const grid = document.getElementById('results-gallery-grid');
            grid.innerHTML = "";

            activeSession.capturedImages.forEach(img => {
                const card = document.createElement('div');
                card.className = "bg-brand-card rounded-2xl border border-brand-border p-4 shadow-sm hover:shadow-premium transition-all duration-300 relative group";

                const format = document.getElementById('export-format-selector').value;
                const imageSrc = activeSession.isSimulated ? img.dataUrl : `${img.dataUrl}?format=${format}`;

                card.innerHTML = `
          <!-- Thumbnail card -->
          <div class="relative overflow-hidden rounded-xl border border-brand-border/60 bg-stone-100 aspect-video mb-4 cursor-zoom-in" onclick="launchZoomModal('${img.filename}', '${img.path}', '${imageSrc}')">
            <img src="${imageSrc}" alt="${img.filename}" class="object-cover w-full h-full group-hover:scale-102 transition-transform duration-300">
            <div class="absolute inset-0 bg-brand-charcoal/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
              <span class="bg-white/95 text-brand-charcoal px-3 py-1.5 rounded-full text-xs font-semibold shadow-sm">Zoom View</span>
            </div>
          </div>

          <!-- Bottom Label Info -->
          <div>
            <div class="flex items-center justify-between gap-2 mb-1.5">
              <span class="text-xs font-mono font-bold text-brand-charcoal truncate" title="${img.filename}">${img.filename}</span>
              <span class="image-format-badge text-[9px] font-mono font-bold bg-brand-blue/10 text-brand-blue px-2 py-0.5 rounded uppercase">PNG</span>
            </div>
            <p class="text-[10px] text-brand-stone font-mono truncate">${img.path}</p>
          </div>

          <!-- Actions deck -->
          <div class="mt-4 pt-3 border-t border-brand-border/60 flex items-center justify-between">
            <span class="text-[10px] text-brand-stone">Pillow optimized</span>
            <button onclick="downloadSingleAsset('${img.filename}', '${imageSrc}')" class="text-brand-blue hover:text-brand-darkBlue font-mono font-bold text-xs flex items-center gap-1">
              <span>Download</span>
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"></path></svg>
            </button>
          </div>
        `;

                grid.appendChild(card);
            });

            updateFormatTagDisplay();
        }

        // Dynamic badge labels updating depending on chosen Pillow format selector value
        function updateFormatTagDisplay() {
            const format = document.getElementById('export-format-selector').value;
            const badges = document.querySelectorAll('.image-format-badge');
            badges.forEach(b => {
                b.textContent = format;
            });

            // Update all download buttons and gallery thumbnails in real API mode to request format
            if (!activeSession.isSimulated) {
                const cards = document.querySelectorAll('#results-gallery-grid > div');
                activeSession.capturedImages.forEach((img, idx) => {
                    const card = cards[idx];
                    if (!card) return;

                    const formatUrl = `${img.dataUrl}?format=${format}`;
                    const imgEl = card.querySelector('img');
                    const zoomArea = card.querySelector('.cursor-zoom-in');
                    const downloadBtn = card.querySelector('button');

                    if (imgEl) imgEl.src = formatUrl;
                    if (zoomArea) zoomArea.setAttribute('onclick', `launchZoomModal('${img.filename}', '${img.path}', '${formatUrl}')`);
                    if (downloadBtn) downloadBtn.setAttribute('onclick', `downloadSingleAsset('${img.filename}', '${formatUrl}')`);
                });
            }
        }

        // RESET WORKSPACE UTILITIES
        function resetWorkspaceSession() {
            activeSession = {
                targetUrl: "",
                cleanDomain: "",
                scope: "all",
                jobId: null,
                discoveredUrls: [],
                selectedUrls: [],
                capturedImages: [],
                isSimulated: activeSession.isSimulated // Maintain mode
            };

            document.getElementById('target-url-input').value = "";
            document.getElementById('live-discovered-counter').textContent = "0";
            document.getElementById('capture-progress-bar-indicator').style.width = "0%";
            document.getElementById('capture-progress-text').textContent = "0 / 0 pages";

            // Reset to setup config phase
            switchWorkspacePhase(1);
            showToast("Workspace session parameters completely cleared.", "info");
        }

        let activeZoomImgIndex = 0;
        let currentZoomMode = "fit"; // "fit", "full", or "custom"
        let currentZoomScale = 1.0;
        let translateX = 0;
        let translateY = 0;
        let isPanMode = false;
        let isDragging = false;
        let startX = 0;
        let startY = 0;

        // ZOOM MODAL LOGICS
        function launchZoomModal(filename, path, dataUrl) {
            // Find active index in captured images array
            activeZoomImgIndex = activeSession.capturedImages.findIndex(img => img.filename === filename);
            if (activeZoomImgIndex === -1) activeZoomImgIndex = 0;

            // Reset zoom/pan parameters for fresh look
            currentZoomScale = 1.0;
            translateX = 0;
            translateY = 0;
            isPanMode = false;
            currentZoomMode = "fit";

            updateZoomModalUI();

            document.getElementById('modal-zoom-container').classList.remove('hidden');

            // Wire up interactive listeners with a small tick
            setTimeout(setupZoomCanvasListeners, 100);
        }

        function closeZoomModal() {
            document.getElementById('modal-zoom-container').classList.add('hidden');
        }

        function updateZoomModalUI() {
            const img = activeSession.capturedImages[activeZoomImgIndex];
            if (!img) return;

            const format = document.getElementById('export-format-selector').value;
            const dataUrl = activeSession.isSimulated ? img.dataUrl : `${img.dataUrl}?format=${format}`;

            document.getElementById('zoom-modal-footer-filename').textContent = img.filename;

            // Format URL path for address bar
            let displayPath = img.path;
            displayPath = displayPath.replace('https://', '').replace('http://', '');
            document.getElementById('zoom-modal-address-bar').textContent = displayPath;

            const modalImg = document.getElementById('zoom-modal-image');
            modalImg.src = dataUrl;

            // Apply zoom scaling & position translates
            applyZoomStyles();

            const downloadBtn = document.getElementById('zoom-modal-download-btn');
            downloadBtn.setAttribute('onclick', `downloadSingleAsset('${img.filename}', '${dataUrl}')`);

            // Build Sidebar List dynamically
            buildZoomModalSidebar();
        }

        function buildZoomModalSidebar() {
            const list = document.getElementById('zoom-modal-sidebar-list');
            list.innerHTML = "";

            activeSession.capturedImages.forEach((img, idx) => {
                const item = document.createElement('button');
                const isActive = idx === activeZoomImgIndex;

                item.className = `w-full text-left p-2.5 rounded-xl border transition-all flex items-start gap-2.5 ${isActive
                        ? 'bg-brand-blue/5 border-brand-blue/30 shadow-sm'
                        : 'bg-white border-brand-border hover:bg-stone-50'
                    }`;
                item.setAttribute('onclick', `switchZoomImage(${idx})`);

                item.innerHTML = `
                    <div class="w-5 h-5 rounded flex items-center justify-center text-[10px] font-mono font-bold mt-0.5 shrink-0 ${isActive ? 'bg-brand-blue text-white' : 'bg-stone-100 text-brand-stone'
                    }">
                        ${String(idx + 1).padStart(2, '0')}
                    </div>
                    <div class="flex-grow min-w-0">
                        <div class="text-[11px] font-mono font-bold text-brand-charcoal truncate" title="${img.filename}">${img.filename}</div>
                        <div class="text-[9px] font-mono text-brand-stone truncate">${img.path}</div>
                    </div>
                `;
                list.appendChild(item);
            });
        }

        function switchZoomImage(idx) {
            if (idx >= 0 && idx < activeSession.capturedImages.length) {
                activeZoomImgIndex = idx;
                updateZoomModalUI();
            }
        }

        function setZoomMode(mode) {
            currentZoomMode = mode;
            if (mode === 'fit' || mode === 'full') {
                currentZoomScale = 1.0;
                translateX = 0;
                translateY = 0;
            }
            updateZoomModalUI();
        }

        function zoomIn(factor = 0.15) {
            currentZoomScale = Math.min(4.0, currentZoomScale + factor);
            currentZoomMode = "custom";
            applyZoomStyles();
        }

        function zoomOut(factor = 0.15) {
            currentZoomScale = Math.max(0.2, currentZoomScale - factor);
            currentZoomMode = "custom";
            applyZoomStyles();
        }

        function zoomToLevel(level) {
            if (level === 'fit') {
                currentZoomMode = "fit";
                currentZoomScale = 1.0;
            } else {
                currentZoomMode = "custom";
                currentZoomScale = Number(level);
            }
            translateX = 0;
            translateY = 0;
            applyZoomStyles();
        }

        function resetView() {
            currentZoomScale = 1.0;
            translateX = 0;
            translateY = 0;
            currentZoomMode = "fit";
            applyZoomStyles();
        }

        function togglePanMode() {
            isPanMode = !isPanMode;
            applyZoomStyles();
        }

        function applyZoomStyles() {
            const modalImg = document.getElementById('zoom-modal-image');
            const fitBtn = document.getElementById('zoom-btn-fit');
            const fullBtn = document.getElementById('zoom-btn-full');
            const percentDisplay = document.getElementById('zoom-percent-display');
            const panBtn = document.getElementById('zoom-pan-toggle-btn');

            if (!modalImg) return;

            // Origin set to top center for vertically large screens
            modalImg.style.transformOrigin = "top center";

            if (currentZoomMode === "fit") {
                modalImg.style.transform = `translate(${translateX}px, ${translateY}px) scale(1)`;
                modalImg.className = "rounded border border-brand-border/80 shadow-premium transition-transform duration-100 ease-out origin-top max-w-full h-auto";
                modalImg.style.width = "";
                currentZoomScale = 1.0;

                if (fitBtn) fitBtn.className = "px-2.5 py-1 text-[10px] font-mono font-bold rounded transition-all bg-white text-brand-blue shadow-sm border border-brand-border/40";
                if (fullBtn) fullBtn.className = "px-2.5 py-1 text-[10px] font-mono font-bold rounded transition-all text-brand-stone hover:text-brand-charcoal";
            } else if (currentZoomMode === "full") {
                modalImg.style.transform = `translate(${translateX}px, ${translateY}px) scale(1)`;
                modalImg.className = "rounded border border-brand-border/80 shadow-premium transition-transform duration-100 ease-out origin-top max-w-none";
                modalImg.style.width = "1024px"; // Fixed standard desktop preview viewport width
                currentZoomScale = 1.0;

                if (fullBtn) fullBtn.className = "px-2.5 py-1 text-[10px] font-mono font-bold rounded transition-all bg-white text-brand-blue shadow-sm border border-brand-border/40";
                if (fitBtn) fitBtn.className = "px-2.5 py-1 text-[10px] font-mono font-bold rounded transition-all text-brand-stone hover:text-brand-charcoal";
            } else {
                // Custom float scaling
                modalImg.style.transform = `translate(${translateX}px, ${translateY}px) scale(${currentZoomScale})`;
                modalImg.className = "rounded border border-brand-border/80 shadow-premium transition-transform duration-100 ease-out origin-top max-w-none";
                modalImg.style.width = "1024px"; // Base width, scale applies transform

                if (fitBtn) fitBtn.className = "px-2.5 py-1 text-[10px] font-mono font-bold rounded transition-all text-brand-stone hover:text-brand-charcoal";
                if (fullBtn) fullBtn.className = "px-2.5 py-1 text-[10px] font-mono font-bold rounded transition-all text-brand-stone hover:text-brand-charcoal";
            }

            // Update percent overlay display
            if (percentDisplay) {
                percentDisplay.textContent = `${Math.round(currentZoomScale * 100)}%`;
            }

            // Update pan mode state highlighting
            if (panBtn) {
                if (isPanMode) {
                    panBtn.className = "w-7 h-7 rounded-full bg-brand-blue text-white flex items-center justify-center transition-all text-xs";
                    modalImg.style.cursor = isDragging ? "grabbing" : "grab";
                } else {
                    panBtn.className = "w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center text-stone-300 hover:text-white transition-all text-xs";
                    modalImg.style.cursor = "default";
                }
            }
        }

        // SETUP CANVAS INTERACTIVE DOCK LISTENERS
        function setupZoomCanvasListeners() {
            const canvasWrapper = document.getElementById('zoom-canvas-wrapper');
            const modalImg = document.getElementById('zoom-modal-image');
            if (!canvasWrapper || !modalImg) return;

            // Ensure listeners are only attached once
            if (canvasWrapper.dataset.listenersInitialized) return;
            canvasWrapper.dataset.listenersInitialized = "true";

            // 1. Mouse wheel smooth scroll with Ctrl to zoom in and out
            canvasWrapper.addEventListener('wheel', function (e) {
                if (e.ctrlKey || e.metaKey || isPanMode) {
                    e.preventDefault();
                    const zoomFactor = 0.08;
                    if (e.deltaY < 0) {
                        zoomIn(zoomFactor);
                    } else {
                        zoomOut(zoomFactor);
                    }
                }
            }, { passive: false });

            // 2. Drag & pan action logic
            canvasWrapper.addEventListener('mousedown', function (e) {
                // Drag triggerable via spacebar panMode, middle mouse button click, or holding Shift
                if (!isPanMode && e.button !== 1 && !e.shiftKey) return;
                isDragging = true;
                
                // Disable smooth transition on movement for snappy cursor feedback
                modalImg.classList.remove('transition-transform');
                
                startX = e.clientX - translateX;
                startY = e.clientY - translateY;
                modalImg.style.cursor = 'grabbing';
                e.preventDefault();
            });

            window.addEventListener('mousemove', function (e) {
                if (!isDragging) return;
                translateX = e.clientX - startX;
                translateY = e.clientY - startY;
                applyZoomStyles();
            });

            window.addEventListener('mouseup', function () {
                if (isDragging) {
                    isDragging = false;
                    modalImg.classList.add('transition-transform');
                    modalImg.style.cursor = isPanMode ? 'grab' : 'default';
                }
            });

            // Double click to fit / reset view
            canvasWrapper.addEventListener('dblclick', function () {
                resetView();
            });

            // Keyboard navigation and commands inside modal
            window.addEventListener('keydown', handleZoomKeyboardShortcuts);
        }

        function handleZoomKeyboardShortcuts(e) {
            const modal = document.getElementById('modal-zoom-container');
            if (!modal || modal.classList.contains('hidden')) return;

            if (e.key === '+' || e.key === '=') {
                zoomIn();
                e.preventDefault();
            } else if (e.key === '-') {
                zoomOut();
                e.preventDefault();
            } else if (e.key === '0') {
                zoomToLevel(1);
                e.preventDefault();
            } else if (e.key === ' ' || e.code === 'Space') {
                togglePanMode();
                e.preventDefault();
            } else if (e.key === 'ArrowRight') {
                switchZoomImage(activeZoomImgIndex + 1);
                e.preventDefault();
            } else if (e.key === 'ArrowLeft') {
                switchZoomImage(activeZoomImgIndex - 1);
                e.preventDefault();
            }
        }

        // DOWNLOAD INDIVIDUAL SCREENSHOTS VIA BROWSER
        async function downloadSingleAsset(filename, dataUrl) {
            const format = document.getElementById('export-format-selector').value;
            const targetFilename = filename.replace('.png', `.${format}`);

            showToast(`Preparing download for: ${targetFilename}...`, "info");

            try {
                if (activeSession.isSimulated) {
                    const a = document.createElement('a');
                    a.href = dataUrl;
                    a.download = targetFilename;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                } else {
                    const response = await fetch(dataUrl);
                    if (!response.ok) throw new Error("Failed to fetch image data");
                    const blob = await response.blob();
                    const blobUrl = URL.createObjectURL(blob);

                    const a = document.createElement('a');
                    a.href = blobUrl;
                    a.download = targetFilename;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);

                    setTimeout(() => URL.revokeObjectURL(blobUrl), 100);
                }
                showToast(`Successfully downloaded: ${targetFilename}`, "success");
            } catch (err) {
                showToast("Download failed: " + err.message, "error");
            }
        }

        // DYNAMIC BULK ZIP PACKAGING (Powered by JSZip loaded in header)
        function downloadAllZip() {
            if (activeSession.capturedImages.length === 0) {
                showToast("No active image files generated to package.", "error");
                return;
            }

            const format = document.getElementById('export-format-selector').value;

            if (activeSession.isSimulated) {
                showToast("Generating optimized bulk ZIP package client-side. Please stand by...", "info");
                const zip = new JSZip();

                activeSession.capturedImages.forEach(img => {
                    const base64Data = img.dataUrl.split(',')[1];
                    const outputFilename = img.filename.replace('.png', `.${format}`);
                    zip.file(outputFilename, base64Data, { base64: true });
                });

                zip.generateAsync({ type: "blob" }).then(function (content) {
                    const zipFilename = `screenshots_audit_${activeSession.cleanDomain || 'archive'}_${format}.zip`;

                    const a = document.createElement('a');
                    a.href = URL.createObjectURL(content);
                    a.download = zipFilename;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);

                    showToast(`ZIP package resolved: ${zipFilename}`, "success");
                }).catch(err => {
                    showToast("Compression failed. Ensure browser permits JSZip downloads.", "error");
                });
            } else {
                // IN REAL MODE, DOWNLOAD DIRECTLY COMPILED ZIP FROM BACKEND!
                showToast("Requesting high-performance Pillow ZIP compiler from server...", "info");
                const zipUrl = `/api/download_all/${activeSession.jobId}?format=${format}`;
                const a = document.createElement('a');
                a.href = zipUrl;
                a.download = `screenshots_audit_${activeSession.cleanDomain || 'archive'}_${format}.zip`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                showToast(`ZIP compiled and downloaded!`, "success");
            }
        }

        // ================= COMPREHENSIVE LEGAL PORTAL TAB SWITCHER =================
        function switchLegalTab(tabId) {
            // Hide all document panels
            document.querySelectorAll('.legal-doc-panel').forEach(panel => {
                panel.classList.add('hidden');
            });
            
            // Show active document panel
            const activePanel = document.getElementById(`legal-doc-${tabId}`);
            if (activePanel) {
                activePanel.classList.remove('hidden');
            }
            
            // Reset and update all tab button CSS styles
            const tabs = ['privacy', 'terms', 'security', 'ethics'];
            tabs.forEach(t => {
                const btn = document.getElementById(`legal-tab-btn-${t}`);
                if (btn) {
                    if (t === tabId) {
                        btn.className = "w-full flex items-center gap-3 px-4 py-3 rounded-xl border text-left text-xs font-mono font-bold transition-all bg-brand-blue/5 border-brand-blue/20 text-brand-blue shadow-sm";
                    } else {
                        btn.className = "w-full flex items-center gap-3 px-4 py-3 rounded-xl border text-left text-xs font-mono font-bold transition-all bg-white border-transparent text-brand-stone hover:bg-stone-100 hover:text-brand-charcoal";
                    }
                }
            });
            
            // Auto scroll inside the content panel to top
            const contentContainer = document.getElementById('legal-content-container');
            if (contentContainer) {
                contentContainer.scrollTop = 0;
            }
        }