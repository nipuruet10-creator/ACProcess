/**
 * Process Development Monthly Report Automation System
 * Module: Export Controller & Master Report Pipeline
 * Coordinates PPTX + PDF + HTML generation with selectable Output Design Patterns
 * Supported Patterns:
 * 1. Walton Executive Crimson (Classic Red Executive Layout)
 * 2. Industrial Innovation Blue (High-Tech Modern Blue Layout - Image 3)
 * WALTON Hi-Tech Industries PLC
 */

const ExportController = {
  selectedTemplate: "walton_executive_crimson",
  _activeExportMonth: null,

  getDefaultMonth() {
    if (typeof MonthWorkbookManager !== 'undefined' && MonthWorkbookManager.getActiveRunningMonth) {
      return MonthWorkbookManager.getActiveRunningMonth();
    }
    return "DEC-2026";
  },

  get activeExportMonth() {
    return this._activeExportMonth || this.getDefaultMonth();
  },
  set activeExportMonth(val) {
    this._activeExportMonth = val;
  },

  handleSelectTemplate(tmpl) {
    this.selectedTemplate = tmpl || "walton_executive_crimson";
    const cardCrimson = document.getElementById('tmpl-card-crimson');
    const cardBlue = document.getElementById('tmpl-card-blue');
    if (cardCrimson && cardBlue) {
      if (this.selectedTemplate === 'walton_executive_crimson') {
        cardCrimson.className = "cursor-pointer border-2 border-red-600 bg-red-50/50 shadow-md rounded-2xl p-4 transition flex items-center gap-3.5";
        cardBlue.className = "cursor-pointer border-2 border-slate-200 bg-white hover:border-slate-300 rounded-2xl p-4 transition flex items-center gap-3.5";
      } else {
        cardCrimson.className = "cursor-pointer border-2 border-slate-200 bg-white hover:border-slate-300 rounded-2xl p-4 transition flex items-center gap-3.5";
        cardBlue.className = "cursor-pointer border-2 border-sky-600 bg-sky-50/50 shadow-md rounded-2xl p-4 transition flex items-center gap-3.5";
      }
    }

    // Real-time update of Online Report shareable URL
    const urlInput = document.getElementById('online-report-url-input');
    if (urlInput) {
      urlInput.value = this.getOnlineReportUrl(this.activeExportMonth, this.selectedTemplate);
    }

    // Update bottom status bar format indicator
    const formatLabel = document.getElementById('modal-active-format-label');
    if (formatLabel) {
      formatLabel.textContent = this.selectedTemplate === 'industrial_innovation_blue' ? 'Industrial Blue (Pattern 2)' : 'Executive Crimson (Pattern 1)';
    }
  },

  /**
   * Generates unique shareable Online Report URL for given month and pattern
   * E.g. /report/sep-2026/pattern-1 or /report/oct-2026/pattern-2
   */
  getOnlineReportUrl(selectedMonth = null, template = null) {
    const sMonth = selectedMonth || this.activeExportMonth || this.getDefaultMonth();
    const tmpl = template || this.selectedTemplate || "walton_executive_crimson";
    const patternSlug = tmpl === "industrial_innovation_blue" ? "pattern-2" : "pattern-1";
    const monthSlug = sMonth.toLowerCase().replace(/[^a-z0-9]/g, "-");

    if (typeof window === 'undefined') {
      return `/#/report/${monthSlug}/${patternSlug}`;
    }

    if (window.location.protocol === 'file:') {
      const base = window.location.href.split('?')[0].split('#')[0];
      return `${base}#/report/${monthSlug}/${patternSlug}`;
    }

    const origin = window.location.origin || '';
    return `${origin}/#/report/${monthSlug}/${patternSlug}`;
  },

  /**
   * Copies shareable Online Report URL to clipboard
   */
  copyOnlineReportUrl(selectedMonth = null) {
    const month = selectedMonth || this.activeExportMonth || this.getDefaultMonth();
    const url = this.getOnlineReportUrl(month, this.selectedTemplate);
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(() => {
        if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
          window.showToast("📋 Online Report URL copied to clipboard!", "success");
        } else {
          alert("Online Report URL copied to clipboard:\n" + url);
        }
      }).catch(() => {
        prompt("Copy Online Report URL:", url);
      });
    } else {
      prompt("Copy Online Report URL:", url);
    }
  },

  /**
   * Opens the Online Report in a new browser tab or current stage
   */
  openOnlineReport(selectedMonth = null, inSameTab = false) {
    const month = selectedMonth || this.activeExportMonth || this.getDefaultMonth();
    const url = this.getOnlineReportUrl(month, this.selectedTemplate);
    if (inSameTab && typeof App !== 'undefined' && App.renderOnlineReport) {
      this.closeExportModal();
      App.renderOnlineReport(month, this.selectedTemplate);
    } else if (typeof window !== 'undefined') {
      window.open(url, '_blank');
    }
  },

  /**
   * Opens the report generation modal with layout options
   */
  generateReport(selectedMonth = null) {
    return this.openExportModal(selectedMonth || this.getDefaultMonth());
  },

  /**
   * Constructs comprehensive report data bundle including dashboard and top works datasets
   */
  async buildReportPayload(selectedMonth = null, template = null) {
    const sMonth = selectedMonth || this.activeExportMonth || this.getDefaultMonth();
    const syncEngine = window.appState && window.appState.syncEngine
      ? window.appState.syncEngine
      : new SyncEngine();

    // Ensure sync has run
    await syncEngine.syncMonth(sMonth);
    let activeSlides = syncEngine.getActiveSlides(sMonth) || [];

    // Filter out any slide where include_in_report is NO (Requirement 2)
    activeSlides = activeSlides.filter(s => s.include_in_report !== "NO" && s.monthly_report !== "NO");

    // Fetch latest photos from Hostinger SSD Server before building payload (single fast sync)
    if (typeof window !== 'undefined' && window.photoManager && window.photoManager.fetchPhotosFromServer) {
      try {
        await window.photoManager.fetchPhotosFromServer(sMonth);
      } catch (pmSyncErr) {
        console.warn("[ExportController] fetchPhotosFromServer warning:", pmSyncErr);
      }
    }

    // Ensure all valid tasks for the month from workbook marked for inclusion are present
    const wMgr = syncEngine.workbookMgr || (window.appState ? window.appState.workbookMgr : null);
    const monthRawTasks = wMgr ? wMgr.getTasksForMonth(sMonth) : [];
    const validMonthTasks = monthRawTasks.filter(t => 
      t.include_in_report !== "NO" && 
      t.monthly_report !== "NO" && 
      ((t.task_name && t.task_name.trim().length > 0) || 
       (t.raw_task_name && t.raw_task_name.trim().length > 0))
    );

    const existingSlideTaskIds = new Set(activeSlides.map(s => s.task_id));
    validMonthTasks.forEach(t => {
      if (!existingSlideTaskIds.has(t.task_id)) {
        activeSlides.push({
          task_id: t.task_id,
          month: sMonth,
          engineer: t.assignee || t.engineer || "Process Engineering",
          raw_task_name: t.task_name,
          slide_title: t.task_name,
          description: t.task_details || "Implemented engineering process improvement for regular production.",
          category: (typeof MasterDataManager !== 'undefined' && MasterDataManager.normalizeTaskCategory)
            ? MasterDataManager.normalizeTaskCategory(t.category, Boolean(t.is_project))
            : (t.category || "Major Development - Process"),
          status: t.status || t.project_status || "Completed",
          is_project: Boolean(t.is_project === true),
          project_status: t.project_status || t.status || "",
          deadline: t.deadline || "",
          status_details: t.status_details || t.project_status_details || "",
          project_status_details: t.project_status_details || t.status_details || "",
          current_status: t.current_status || t.status_details || t.project_status_details || "",
          investment: t.investment || (t.savings ? `BDT ${t.savings}` : "In-house / Direct Implementation"),
          include_in_report: "YES",
          photo: t.photo_1 || t.photo || null,
          photo_before: t.before_photo || t.photo_1 || null,
          photo_after: t.after_photo || t.photo_2 || null
        });
        existingSlideTaskIds.add(t.task_id);
      }
    });

    // Include Strategic Projects from ProjectsView (walton_strategic_projects_permanent_v1)
    let strategicProjects = [];
    try {
      if (typeof ProjectsView !== 'undefined' && typeof ProjectsView.getProjects === 'function') {
        strategicProjects = ProjectsView.getProjects() || [];
      } else if (typeof localStorage !== 'undefined') {
        const rawProj = localStorage.getItem('walton_strategic_projects_permanent_v1');
        if (rawProj) strategicProjects = JSON.parse(rawProj) || [];
      }
    } catch (e) {}

    const existingSlideNames = new Set(activeSlides.map(s => String(s.slide_title || s.raw_task_name || s.task_name || '').trim().toLowerCase()).filter(Boolean));
    strategicProjects.forEach(p => {
      if (!p || !p.task_id || !p.task_name) return;
      if (typeof ProjectsView !== 'undefined' && typeof ProjectsView.isProjectDeleted === 'function' && ProjectsView.isProjectDeleted(p.task_id)) {
        return;
      }
      const normName = String(p.task_name).trim().toLowerCase();
      if (existingSlideTaskIds.has(p.task_id) || existingSlideNames.has(normName)) return;

      const pStatusRaw = String(p.project_status || p.status || 'Ongoing').toLowerCase();
      const pCatRaw = String(p.category || '').toLowerCase();
      const isCompleted = pStatusRaw.includes('complete') || pCatRaw.includes('completed');
      const impactList = Array.isArray(p.impact)
        ? p.impact
        : String(p.task_details || p.impact || '').split(/[\n•]/).map(i => i.trim()).filter(Boolean);

      activeSlides.push({
        task_id: p.task_id,
        month: sMonth,
        engineer: p.assignee || p.engineer || "Sazzad (50463)",
        assignee: p.assignee || p.engineer || "Sazzad (50463)",
        raw_task_name: p.task_name,
        slide_title: p.task_name,
        description: p.overview || p.description || "",
        impact: impactList,
        category: isCompleted ? "Completed Projects" : "Ongoing Projects",
        status: isCompleted ? "Completed" : "Ongoing",
        project_status: isCompleted ? "Completed" : "Ongoing",
        is_project: true,
        deadline: p.deadline || "",
        current_status: p.current_status || p.status_details || p.project_status_details || (isCompleted ? "Completed" : "Ongoing"),
        status_details: p.status_details || p.project_status_details || p.current_status || (isCompleted ? "Completed" : "Ongoing"),
        project_status_details: p.project_status_details || p.status_details || p.current_status || (isCompleted ? "Completed" : "Ongoing"),
        include_in_report: "YES",
        photo: p.photo_1 || p.photo || p.before_photo || null,
        photo_before: p.before_photo || p.photo_1 || null,
        photo_after: p.after_photo || p.photo_2 || p.photo_1 || p.photo || null
      });
      existingSlideTaskIds.add(p.task_id);
      if (normName) existingSlideNames.add(normName);
    });

    // Resolve full photos from photoManager across all active slides
    activeSlides.forEach(s => {
      if (typeof window !== 'undefined' && window.photoManager && window.photoManager.getTaskPhotos) {
        const pmPhotos = window.photoManager.getTaskPhotos(s.task_id, sMonth);
        if (pmPhotos) {
          const pAfter = pmPhotos.after_photo || pmPhotos.photo_2;
          const pBefore = pmPhotos.before_photo || pmPhotos.photo_1;
          if (pAfter) s.photo_after = pAfter;
          if (pBefore) s.photo_before = pBefore;
          s.photo = s.photo_after || s.photo_before || s.photo;
        }
      }
    });

    // 1. Resolve Top Works Data from TopWorksManager
    let topWorksData = null;
    if (typeof TopWorksManager !== 'undefined') {
      topWorksData = TopWorksManager.getTopWorksForMonth(sMonth);
    } else {
      topWorksData = {
        completedTop5: ["", "", "", "", ""],
        ongoingTop5: [
          { sl: 1, name: "CNC Tube Bending & End Shaping M/C Automation Development", progress: "Trail run and modification ongoing", deadline: "Oct, 2026" },
          { sl: 2, name: "CNC Turret Punch Machine Project", progress: "Machine manufacturing almost done; PSI preparation ongoing", deadline: "Oct, 2026" },
          { sl: 3, name: "Evaporator Brazing Fixture for without water brazing", progress: "One model running under observation and working for rest model", deadline: "Sep, 2026" },
          { sl: 4, name: "MPE Tube rust repair process development", progress: "Mass production trial ongoing", deadline: "Oct, 2026" },
          { sl: 5, name: "New fin material (Aluzinc Sheet) supplier (MAX) development for Evaporator and condenser", progress: "All test completed, Trial production lot order is ongoing", deadline: "Dec, 2026" }
        ]
      };
    }

    // 2. Resolve Monthly Cost Savings from CostSavingTracker
    let costData = null;
    if (typeof CostSavingTracker !== 'undefined') {
      costData = CostSavingTracker.calculate(activeSlides, sMonth);
    } else {
      costData = {
        monthlySavings: [
          { m: "September", val: "BDT 0" },
          { m: "October", val: "BDT 0" },
          { m: "November", val: "BDT 0" },
          { m: "December", val: "BDT 0" }
        ],
        currentImpact: "0 TK",
        currentMonthLabel: sMonth,
        yearlyImpact: "0 TK",
        currentCostBDT: 0,
        yearlyCostBDT: 0
      };
    }

    // 3. Dynamic Category Counting for the 8 KPI Cards (matching reference Page 3)
    let processCount = 0;
    let toolsCount = 0;
    let partsCount = 0;
    let costCount = 0;
    let manpowerCount = 0;
    let materialCount = 0;

    // Order slides: Standard process tasks first, followed by Completed Projects & Ongoing Projects right before Top 5 summary
    const standardSlides = [];
    const completedProjectSlides = [];
    const ongoingProjectSlides = [];

    activeSlides.forEach(s => {
      const cat = (s.category || '').toLowerCase();
      const title = (s.slide_title || s.raw_task_name || s.task_name || '').toLowerCase();
      const status = (s.status || s.project_status || '').toLowerCase();
      const isProj = Boolean(s.is_project === true || cat.includes('ongoing project') || cat.includes('completed project'));

      if (isProj) {
        if (status.includes('complete') || cat.includes('completed project')) {
          completedProjectSlides.push({ ...s, is_project: true, project_status: "Completed" });
        } else {
          ongoingProjectSlides.push({ ...s, is_project: true, project_status: "Ongoing" });
        }
      } else {
        standardSlides.push(s);
        if (cat.includes('tool') || cat.includes('die') || cat.includes('fixture') || cat.includes('jig')) {
          toolsCount++;
        } else if (cat.includes('part') || cat.includes('component')) {
          partsCount++;
        } else if (cat.includes('material') || cat.includes('chemical')) {
          materialCount++;
        } else if (cat.includes('cost') || cat.includes('saving')) {
          costCount++;
        } else if (cat.includes('manpower')) {
          manpowerCount++;
        } else {
          processCount++;
        }
      }
    });

    const completedCount = completedProjectSlides.length;
    let ongoingCount = ongoingProjectSlides.length;

    if (ongoingCount === 0 && topWorksData && topWorksData.ongoingTop5) {
      ongoingCount = topWorksData.ongoingTop5.filter(p => p.name && p.name.trim() && p.name.trim() !== "—").length;
    }

    const cleanCurrentImpact = (costData.currentImpact || "0 TK").replace(/\s*TK(\s*TK)+/gi, " TK");
    const cleanYearlyImpact = (costData.yearlyImpact || "0 TK").replace(/\s*TK(\s*TK)+/gi, " TK");

    const kpis = [
      { val: `${processCount}`, label: "Process Developed", icon: "⚙", note: null },
      { val: `${toolsCount}`, label: "Tools Developed", icon: "🔧", note: null },
      { val: `${partsCount}`, label: "Parts Developed", icon: "■", note: null },
      { val: `${costCount}`, label: "Cost Optimisation", icon: "💰", note: null },
      { val: `${manpowerCount}`, label: "Manpower Optimization", icon: "👥", note: null },
      { val: `${materialCount}`, label: "Material Developments", icon: "📋", note: null },
      { val: `${completedCount}`, label: "Completed Projects", icon: "✔", note: null },
      { val: `${ongoingCount}`, label: "New Projects/ Ongoing", icon: "🚀", note: null }
    ];

    const orderedSlides = [...standardSlides, ...completedProjectSlides, ...ongoingProjectSlides];

    const reportData = {
      month: sMonth,
      template: template || this.selectedTemplate || "walton_executive_crimson",
      slides: orderedSlides,
      totalTasks: orderedSlides.length,
      kpis: {
        yearlyImpact: `৳ ${cleanYearlyImpact.replace(/৳\s*/g, '')}`,
        monthlyImpact: `৳ ${cleanCurrentImpact.replace(/৳\s*/g, '')}`,
        processDeveloped: processCount,
        materialDevelopments: materialCount
      },
      dashboardData: {
        monthlySavings: costData.monthlySavings,
        currentImpact: cleanCurrentImpact,
        currentMonthLabel: sMonth,
        yearlyImpact: cleanYearlyImpact,
        kpis: kpis
      },
      topWorksData: topWorksData,
      _photosPreFetched: true
    };

    return { reportData, activeSlides };
  },

  /**
   * Export 100% Editable PowerPoint (PPTX)
   */
  async exportPPTX(selectedMonth = null, template = null, btnEl = null) {
    const sMonth = selectedMonth || this.activeExportMonth || this.getDefaultMonth();
    const tmpl = template || this.selectedTemplate || "walton_executive_crimson";
    const origBtnHtml = btnEl ? btnEl.innerHTML : null;
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.innerHTML = '<span>⏳</span> <span>Generating PPTX...</span>';
    }
    if (typeof window.showToast === 'function') {
      window.showToast(`⏳ Preparing PPTX slides for ${sMonth}...`, "info");
    }
    try {
      const { reportData, activeSlides } = await this.buildReportPayload(sMonth, tmpl);
      if (activeSlides.length === 0) {
        alert(`No active report slides found for ${sMonth}. Please add tasks and include them.`);
        return null;
      }

      if (typeof window.showToast === 'function') {
        window.showToast(`Generating Editable PPTX (${activeSlides.length} slides)...`, "info");
      }

      const pptxGen = window.pptxGenerator || (typeof PPTXGenerator !== 'undefined' ? new PPTXGenerator() : null);
      if (!pptxGen) {
        throw new Error("PPTX Generator engine not available");
      }

      const fileName = await pptxGen.generatePresentation(reportData, tmpl);
      if (fileName && typeof window.showToast === 'function') {
        window.showToast(`✅ Downloaded: ${fileName}`, "success");
      }
      return fileName;
    } catch (err) {
      console.error("PPTX Export failed:", err);
      if (typeof window.showToast === 'function') {
        window.showToast("❌ PPTX Export error: " + err.message, "error");
      }
      alert("PPTX Export error: " + err.message);
      return null;
    } finally {
      if (btnEl && origBtnHtml !== null) {
        btnEl.disabled = false;
        btnEl.innerHTML = origBtnHtml;
      }
    }
  },

  /**
   * Export Standalone Portable HTML Deck
   */
  async exportHTML(selectedMonth = null, template = null) {
    const sMonth = selectedMonth || this.activeExportMonth || this.getDefaultMonth();
    const tmpl = template || this.selectedTemplate || "walton_executive_crimson";
    try {
      const { reportData, activeSlides } = await this.buildReportPayload(sMonth, tmpl);
      if (activeSlides.length === 0) {
        alert(`No active report slides found for ${sMonth}. Please add tasks and include them.`);
        return null;
      }

      const htmlContent = HTMLReportGenerator.generateStandaloneHTML(reportData, tmpl);
      const htmlBlob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
      const htmlUrl = URL.createObjectURL(htmlBlob);
      const a = document.createElement('a');
      a.href = htmlUrl;
      const tmplTag = tmpl === 'industrial_innovation_blue' ? 'Industrial_Blue' : 'Executive_Crimson';
      a.download = `Monthly_Report_${sMonth.replace(/[^a-zA-Z0-9]/g, '_')}_${tmplTag}.html`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(htmlUrl), 1000);
      return a.download;
    } catch (err) {
      console.error("HTML Export failed:", err);
      alert("HTML Export error: " + err.message);
      return null;
    }
  },

  /**
   * Export Vector PDF
   */
  async exportPDF(selectedMonth = null, template = null) {
    const sMonth = selectedMonth || this.activeExportMonth || this.getDefaultMonth();
    const tmpl = template || this.selectedTemplate || "walton_executive_crimson";
    try {
      const { reportData, activeSlides } = await this.buildReportPayload(sMonth, tmpl);
      if (activeSlides.length === 0) {
        alert(`No active report slides found for ${sMonth}. Please add tasks and include them.`);
        return null;
      }

      return await PDFReportGenerator.generatePDF(reportData, tmpl);
    } catch (err) {
      console.error("PDF Export failed:", err);
      alert("PDF Export error: " + err.message);
      return null;
    }
  },

  renderModalContainer() {
    let container = document.getElementById('export-modal-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'export-modal-container';
      document.body.appendChild(container);
    }
    return container;
  },

  closeExportModal() {
    const container = document.getElementById('export-modal-container');
    if (container) container.innerHTML = '';
  },

  /**
   * Opens the Walton Executive Export Center modal with direct template format selection
   */
  async openExportModal(selectedMonth = null) {
    const sMonth = selectedMonth || this.activeExportMonth || this.getDefaultMonth();
    this.activeExportMonth = sMonth;
    const { reportData, activeSlides } = await this.buildReportPayload(sMonth);
    if (activeSlides.length === 0) {
      alert(`No active report slides found for ${sMonth}. Please add tasks and set inclusion to YES first.`);
      return;
    }

    const totalSlides = activeSlides.length + 4;
    const container = this.renderModalContainer();

    container.innerHTML = `
      <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-md">
        <div class="relative w-full max-w-3xl bg-white border border-slate-200 rounded-3xl shadow-2xl p-6 sm:p-8 text-slate-800 flex flex-col">
          
          <!-- Header -->
          <div class="flex items-start justify-between pb-4 border-b border-slate-100">
            <div class="flex items-center gap-3.5">
              <img src="assets/img/walton_logo.png" alt="WALTON" class="h-10 w-auto object-contain flex-shrink-0 drop-shadow-sm">
              <div>
                <div class="flex items-center gap-2">
                  <span class="px-2.5 py-0.5 rounded text-[10px] font-mono font-bold bg-red-600 text-white shadow-sm">
                    WALTON EXECUTIVE EXPORT CENTER
                  </span>
                  <span class="text-xs font-mono text-slate-400">${selectedMonth} &bull; ${totalSlides} Slides</span>
                </div>
                <h2 class="text-xl font-black text-slate-800 mt-1">Download Monthly Engineering Report</h2>
                <p class="text-xs text-slate-400 mt-0.5">Select your preferred design pattern and download in PPTX, HTML, PDF, or view Online.</p>
              </div>
            </div>
            <button onclick="ExportController.closeExportModal()" class="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
            </button>
          </div>

          <!-- DESIGN PATTERN / FORMAT SELECTION (2 UNIQUE FORMATS) -->
          <div class="mt-5 mb-3">
            <div class="flex items-center justify-between mb-2.5">
              <span class="text-xs font-bold text-slate-700 uppercase tracking-wider font-mono">
                Step 1: Choose Slide Design Pattern
              </span>
              <span class="text-[11px] text-slate-400">Click to switch design theme</span>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              
              <!-- Pattern 1: Walton Executive Crimson -->
              <div id="tmpl-card-crimson" onclick="ExportController.handleSelectTemplate('walton_executive_crimson')" 
                   class="cursor-pointer border-2 ${this.selectedTemplate === 'walton_executive_crimson' ? 'border-red-600 bg-red-50/50 shadow-md' : 'border-slate-200 bg-white hover:border-slate-300'} rounded-2xl p-4 transition flex items-center gap-3.5">
                <div class="w-11 h-11 rounded-xl bg-red-600 text-white flex items-center justify-center font-black text-lg flex-shrink-0 shadow-sm shadow-red-200">
                  W
                </div>
                <div class="flex-1 min-w-0">
                  <div class="flex items-center justify-between">
                    <h4 class="text-xs font-black text-slate-800 truncate">Walton Executive Crimson</h4>
                    <span class="text-[10px] font-mono font-bold text-red-600 bg-red-50 px-2 py-0.5 rounded border border-red-200">Pattern 1</span>
                  </div>
                  <p class="text-[11px] text-slate-500 mt-0.5 line-clamp-1">Classic Walton Red executive layout with dual-aspect metrics</p>
                </div>
              </div>

              <!-- Pattern 2: Industrial Innovation Blue (Image 3) -->
              <div id="tmpl-card-blue" onclick="ExportController.handleSelectTemplate('industrial_innovation_blue')" 
                   class="cursor-pointer border-2 ${this.selectedTemplate === 'industrial_innovation_blue' ? 'border-sky-600 bg-sky-50/50 shadow-md' : 'border-slate-200 bg-white hover:border-slate-300'} rounded-2xl p-4 transition flex items-center gap-3.5">
                <div class="w-11 h-11 rounded-xl bg-gradient-to-tr from-sky-600 to-blue-700 text-white flex items-center justify-center font-black text-lg flex-shrink-0 shadow-sm shadow-sky-200">
                  💎
                </div>
                <div class="flex-1 min-w-0">
                  <div class="flex items-center justify-between">
                    <h4 class="text-xs font-black text-slate-800 truncate">Industrial Innovation Blue</h4>
                    <span class="text-[10px] font-mono font-bold text-sky-600 bg-sky-50 px-2 py-0.5 rounded border border-sky-200">Pattern 2</span>
                  </div>
                  <p class="text-[11px] text-slate-500 mt-0.5 line-clamp-1">High-tech modern industrial blue design with hero photo</p>
                </div>
              </div>

            </div>
          </div>

          <!-- Format Cards Grid (Only PPT and PDF - Requirement 7) -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-5 my-4">
            
            <!-- 1. PowerPoint (.pptx) -->
            <div class="bg-white border-2 border-red-200 hover:border-red-400 rounded-2xl p-6 flex flex-col justify-between transition group shadow-sm hover:shadow-md">
              <div>
                <div class="w-12 h-12 rounded-xl bg-red-50 text-red-600 border border-red-200 flex items-center justify-center text-2xl mb-3 group-hover:scale-105 transition">
                  📊
                </div>
                <h3 class="text-base font-black text-slate-800">PowerPoint Presentation (.pptx)</h3>
                <p class="text-xs text-slate-500 mt-1.5 leading-relaxed">
                  100% native editable OpenXML slides formatted with your selected design pattern. All photos embedded in full quality.
                </p>
                <div class="mt-3 flex items-center gap-1.5 text-[11px] font-mono text-emerald-600 font-bold">
                  <span>✔</span> <span>100% Editable in MS PowerPoint</span>
                </div>
              </div>
              <button id="btn-export-pptx" onclick="ExportController.handleDownloadPPTX('${selectedMonth}')" class="mt-6 w-full py-3 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-black text-white shadow-lg shadow-red-200/50 transition flex items-center justify-center gap-2 cursor-pointer">
                <span>Download .pptx</span>
              </button>
            </div>

            <!-- 2. Vector PDF (.pdf) -->
            <div class="bg-white border-2 border-amber-200 hover:border-amber-400 rounded-2xl p-6 flex flex-col justify-between transition group shadow-sm hover:shadow-md">
              <div>
                <div class="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center text-2xl mb-3 group-hover:scale-105 transition">
                  📄
                </div>
                <h3 class="text-base font-black text-slate-800">Vector PDF Document (.pdf)</h3>
                <p class="text-xs text-slate-500 mt-1.5 leading-relaxed">
                  High-resolution vector PDF export. Crisp 16:9 widescreen layout optimized for executive meetings and printing.
                </p>
                <div class="mt-3 flex items-center gap-1.5 text-[11px] font-mono text-amber-600 font-bold">
                  <span>✔</span> <span>Crisp High-Res Vector Format</span>
                </div>
              </div>
              <button id="btn-export-pdf" onclick="ExportController.handleDownloadPDF('${selectedMonth}')" class="mt-6 w-full py-3 px-4 rounded-xl bg-amber-600 hover:bg-amber-500 text-xs font-black text-white shadow-lg shadow-amber-200/50 transition flex items-center justify-center gap-2 cursor-pointer">
                <span>Download PDF</span>
              </button>
            </div>

          </div>

          <!-- Bottom Master Action Bar -->
          <div class="pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
            <div class="text-slate-400 flex items-center gap-2">
              <span class="text-emerald-600 font-bold">● System Ready</span>
              <span>&bull;</span>
              <span>Format: <strong id="modal-active-format-label" class="text-slate-700">${this.selectedTemplate === 'industrial_innovation_blue' ? 'Industrial Blue (Pattern 2)' : 'Executive Crimson (Pattern 1)'}</strong></span>
            </div>
            <div class="flex items-center gap-3 w-full sm:w-auto">
              <button onclick="ExportController.closeExportModal()" class="w-full sm:w-auto px-4 py-2 rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-50 font-semibold shadow-sm cursor-pointer">
                Close
              </button>
              <button id="btn-export-all" onclick="ExportController.handleDownloadAll('${selectedMonth}')" class="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-gradient-to-r from-red-600 via-rose-600 to-red-700 hover:from-red-500 hover:to-rose-600 text-white font-black shadow-xl shadow-red-200/50 transition flex items-center justify-center gap-2 cursor-pointer">
                <span>🚀</span>
                <span>Download Both (PPT + PDF)</span>
              </button>
            </div>
          </div>

        </div>
      </div>
    `;
  },

  async handleDownloadPPTX(selectedMonth) {
    const btn = document.getElementById('btn-export-pptx');
    if (btn) btn.innerHTML = '⌛ Generating PPTX...';
    try {
      const fileName = await this.exportPPTX(selectedMonth, this.selectedTemplate);
      if (fileName) {
        if (btn) btn.innerHTML = '✔ Downloaded PPTX';
      } else {
        if (btn) btn.innerHTML = 'Download .pptx';
      }
    } catch (e) {
      alert("PowerPoint export failed: " + e.message);
      if (btn) btn.innerHTML = 'Download .pptx';
    }
  },

  async handleDownloadHTML(selectedMonth) {
    const btn = document.getElementById('btn-export-html');
    if (btn) btn.innerHTML = '⌛ Generating HTML...';
    try {
      const fileName = await this.exportHTML(selectedMonth, this.selectedTemplate);
      if (fileName) {
        if (btn) btn.innerHTML = '✔ Downloaded HTML';
      } else {
        if (btn) btn.innerHTML = 'Download .html';
      }
    } catch (e) {
      alert("HTML export failed: " + e.message);
      if (btn) btn.innerHTML = 'Download .html';
    }
  },

  async handleDownloadPDF(selectedMonth) {
    const btn = document.getElementById('btn-export-pdf');
    if (btn) btn.innerHTML = '⌛ Generating PDF...';
    try {
      const res = await this.exportPDF(selectedMonth, this.selectedTemplate);
      if (btn) btn.innerHTML = '✔ Downloaded PDF';
    } catch (e) {
      alert("PDF export failed: " + e.message);
      if (btn) btn.innerHTML = 'Download PDF';
    }
  },

  async handleDownloadAll(selectedMonth) {
    const btn = document.getElementById('btn-export-all');
    if (btn) btn.innerHTML = '<span>⌛</span> <span>Generating PPT & PDF...</span>';
    let pptSuccess = false;
    let pdfSuccess = false;
    let errors = [];
    try {
      try {
        const pptRes = await this.exportPPTX(selectedMonth, this.selectedTemplate);
        if (pptRes) pptSuccess = true;
      } catch (errPpt) {
        console.error("PPTX export in batch failed:", errPpt);
        errors.push("PPTX: " + errPpt.message);
      }
      try {
        const pdfRes = await this.exportPDF(selectedMonth, this.selectedTemplate);
        if (pdfRes) pdfSuccess = true;
      } catch (errPdf) {
        console.error("PDF export in batch failed:", errPdf);
        errors.push("PDF: " + errPdf.message);
      }
      if (pptSuccess && pdfSuccess) {
        if (btn) btn.innerHTML = '<span>✔</span> <span>PPT & PDF Generated!</span>';
      } else if (pptSuccess || pdfSuccess) {
        if (btn) btn.innerHTML = `<span>✔</span> <span>${pptSuccess ? 'PPT' : 'PDF'} Generated</span>`;
        if (errors.length > 0) alert("Notice: " + errors.join("; "));
      } else {
        throw new Error(errors.join("; ") || "Could not generate reports.");
      }
    } catch (e) {
      alert("Export failed: " + e.message);
      if (btn) btn.innerHTML = '<span>🚀</span> <span>Download Both (PPT + PDF)</span>';
    }
  },

  /**
   * Opens online cloud presentation link with permission verification
   * Automatically creates a new presentation document if default
   */
  openOnlineDocs(selectedMonth) {
    const defaultOwner = "nipu.ruet10@gmail.com";
    const allowedEmailsStr = localStorage.getItem('walton_online_docs_emails') || '';
    let targetUrl = (localStorage.getItem('walton_google_slides_url') || '').trim();
    
    // Check permission if restriction list is configured
    if (allowedEmailsStr.trim()) {
      const allowed = allowedEmailsStr.split(/[\n,;]+/).map(e => e.trim().toLowerCase()).filter(Boolean);
      const userPromptEmail = prompt(`Online Presentation Access Protected.\nOwner: ${defaultOwner}\nPlease enter your authorized Walton email to verify access:`);
      if (!userPromptEmail) return;
      const cleanInput = userPromptEmail.trim().toLowerCase();
      if (!allowed.includes(cleanInput) && cleanInput !== defaultOwner) {
        alert(`Access Denied: The email "${userPromptEmail}" is not in the authorized list.\nPlease contact ${defaultOwner} to grant access in Settings.`);
        return;
      }
    }

    // If no custom presentation URL is set, or if set to the generic dashboard,
    // open the official Google Slides document creation URL to create a real file!
    if (!targetUrl || targetUrl === 'https://docs.google.com/presentation/u/0/' || targetUrl === 'https://docs.google.com/presentation/u/0') {
      targetUrl = 'https://docs.google.com/presentation/u/0/create';
    }

    // Open Google Slides presentation in a new tab
    window.open(targetUrl, '_blank');
  }
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = ExportController;
} else if (typeof window !== 'undefined') {
  window.ExportController = ExportController;
}
