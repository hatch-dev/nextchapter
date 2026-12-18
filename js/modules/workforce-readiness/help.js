/* ─────────────────────────────────────────────────────────────
   workforce-readiness/help.js — AI-Ready Workforce's "? Help" guide
   ─────────────────────────────────────────────────────────────
   Ported from the reference build's renderModal() help branch
   (Workforce-app.js, build (bb), 16 Dec 2026: "the guide is written
   on the Culture module's model"), which hand-built the overlay. Here
   it is content only: js/features/help.js renders it and owns the
   { shared: … } blocks that describe features every program has.

   Replaced by the shell's shared blocks, as Culture's are, because on
   the shared shell they describe a different thing than the
   reference's text did: Signing In & Organizations, Track Program,
   the Tools list, Organization & Team, and Data & Privacy. Everything
   else is the reference's text, verbatim. The phase cards are read
   from the program's own PH and PHASE_DESCS (WF.helpPhases in
   module.js), as the reference's guide read them.
   ───────────────────────────────────────────────────────────── */
(function () {
  'use strict';
  if (!window.Modules || !window.WF || !WF.helpPhases) return;

  Modules.defineHelp('workforce-readiness', {
    title: '90 Days to an AI-Ready Workforce',
    intro: 'A step-by-step tool for building a workforce that is ready for AI, built on Faisal Hoque’s published frameworks. This guide explains how the module is organized and how each of its pages and tools works.',

    sections: [
      {
        title: 'What This Is',
        body: 'Four timed phases take you through the first 90 days, from an assessment of where your workforce stands to the first Workforce Review. A fifth phase, Evolve, keeps the work going after Day 90. Each phase breaks into guided steps, and each phase produces output documents you can print. Your progress, records, and outputs are saved to your organization’s shared workspace as you work.'
      },
      {
        title: 'Getting Around',
        rows: [
          { k: 'Top bar', v: 'Home · Learn · Framework · Dashboard · Insights on the left. The module switcher, your profile chip, Help, the Light/Dark toggle, Team Chat and the More menu sit at the top right.' },
          { k: 'Left sidebar', v: 'Shows the overview, all five phases with their steps, and each phase’s outputs. Click a phase to open or close its list. « Minimize narrows the sidebar to a rail of phase numbers, » widens it again, and ☰ hides it.' },
          { k: 'Phase pages', v: 'Open a phase from the sidebar or the Framework page. Each shows the 90-day timeline, what the phase does, its video, four figures for your organization, progress through its steps, the steps themselves, and links to its outputs.' },
          { k: 'Step pages', v: 'Each step opens with a four-slide carousel: why the step matters, what you record, how to do it, and what you leave with. The “Assigned to” bar names the members who own the step. The work is below the carousel, and some steps divide it into tabs. When the work is finished, choose ✓ Mark step complete and continue →. If the step still needs something, the page says what is missing. Steps build on each other, so work them in order.' },
          { k: 'Back', v: '← Back returns you to the page you came from.' }
        ]
      },
      { shared: 'signin' },
      { shared: 'modules' },
      {
        title: 'The Five Phases',
        phases: WF.helpPhases()
      },
      {
        title: 'Workforce Dashboard',
        body: 'Dashboard in the top nav opens the Workforce Dashboard, the first page of Evolve. When something needs a decision, “Needs attention” at the top names it, the person responsible, and the page where the work is done. The capability model sets the people you need against the people you have in four layers: Technical Depth, Domain Capability, Everyday Competencies, and Learning Infrastructure. Open the board → on a layer opens the page where its numbers and ratings are kept. “The redesign” shows each function’s current maturity, its target maturity, and its place in the order. Three boxes give the dates of the next AI Oversight Group meeting, the next quarterly Workforce Review, and the next annual Workforce Review. Below them are Workforce Redesign, Building Capability, Managing People and AI, the Project Portfolio, the Data Bank of every output, the Assessment Battery’s results, and the Review log.'
      },
      {
        title: 'Standing Pages',
        body: 'After Day 90 the work continues on standing pages. They are never marked complete, and their records stay open to change.',
        rows: [
          { k: '5.2 Workforce Figures', v: 'Every figure your organization has entered that is still in use after the 90 days, in sections such as People with each capability, Training pathways, and AI-critical roles. You can change a figure at any time. Once a month the page opens an update. In it you change each figure that has moved and mark the others “Not changed” or “Not checked”.' },
          { k: '5.3 Process Designer', v: 'Design or map the process of any AI project that changes how a team works, with the people, AI, and systems in each step. + Add a process starts a new one.' },
          { k: '5.4 Analytics', v: 'Analytical signals, each linked to the page that needs attention, and cards such as Capability gaps over time, People you have and people you need, and Largest gaps. ▾ Save as PDF prints the page.' },
          { k: 'Capability boards', v: 'Opened with Open the board → on each layer of the Workforce Dashboard. The Technical Depth and Domain Capability boards hold the number of people each capability has and the number it needs. The Everyday Competencies board holds each team’s ratings and the training rounds. The Learning Infrastructure board holds four ratings: Funding, Protected learning time, Reskilling that leads to real roles, and Manager accountability.' },
          { k: 'Workforce Redesign', v: 'Opened from the Workforce Dashboard. It holds the functions and teams, the redesign direction, the redesigned roles, and your possible futures.' },
          { k: 'Building Capability', v: 'Opened from the Workforce Dashboard. It holds the training pathways, hires and partners, competency training rounds, and the AI-critical roles.' },
          { k: 'Managing People and AI', v: 'Opened from the Workforce Dashboard. It holds the charters for your AI systems, the oversight group and its meetings, and resilience and flexibility.' },
          { k: 'Project Portfolio', v: 'Opened from the Workforce Dashboard. It lists every AI project by stage: Blue Sky, Exploration, Development, and Operational.' }
        ]
      },
      {
        title: 'Workforce Reviews',
        body: 'The first Workforce Review is step 4.3, at Day 90. After that, the Workforce Dashboard shows the date of the next quarterly review, and Run the review opens it. The review page shows where the workforce stands, then an agenda of seven items and any agenda items your organization has added. Work through each item, open the page where the work is done, and choose Mark complete. The last item, Assessment, asks what worked well, what did not work, and what the biggest remaining risk is. At the first review it also asks you to answer the Assessment Battery again. When every item is complete, choose ✓ Log this review. Logged reviews are listed in the Review log on the Workforce Dashboard.',
        rows: [
          { k: 'Annual review', v: 'Every fourth Workforce Review is the annual review. Its first item also asks you to rate every team’s competencies again, and its last item also asks you to answer the Assessment Battery again.' },
          { k: 'Oversight meeting', v: 'Run the meeting on the Workforce Dashboard opens the AI Oversight Group meeting. Work through the standing checks, note what the group found, and record any decisions about AI systems. Close the meeting sets the date of the next one.' },
          { k: 'Monthly update', v: 'Between reviews, the figures are updated once a month on page 5.2 Workforce Figures.' },
          { k: 'Settings', v: '▸ Settings under each of the three boxes on the Workforce Dashboard shows how often the review or the meeting is held and who its members are.' }
        ]
      },
      { shared: 'team' },
      { shared: 'track' },
      {
        title: 'Outputs & the Report Manager',
        body: 'Each phase produces output documents. They are listed under the phase in the sidebar and on the phase page, and gathered in the Data Bank on the Workforce Dashboard. Every output has ▾ Save as PDF, and some offer Summary or Full. The Report Manager, in the More menu, builds a report of your own. Choose + New report, pick what it contains, and print it.'
      },
      {
        title: 'Learn and Insights',
        body: 'Learn holds the articles and books behind the program. Insights gathers Faisal Hoque’s latest writing and conversations, in three tabs: Latest Thoughts, Conversations, and Worth Your Time. Each item links to the original.'
      },
      {
        shared: 'tools',
        extra: [
          { ic: '✦ AI Guide', d: 'Once switched on, the Ask Danni button sits at the bottom right. Danni knows which step you are on. Ask about the step, the research behind it, or what to do next. On by default; an administrator can switch it off under AI Features on the Org &amp; Team page.' },
          { ic: '▧ Report Manager', d: 'More menu. Builds and prints a report of your own.' },
          { ic: '▾ Save as PDF', d: 'On every output, on the Analytics page, and in Module Management. Prints or saves a formatted copy.' }
        ]
      },
      { shared: 'privacy' }
    ]
  });
})();
