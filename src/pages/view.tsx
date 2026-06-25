import { useRef, useState } from "react";
import "./view.css";
import projectData from "../bzy_lms.json";

import html2canvas from "html2canvas";
import jsPDF from "jspdf";

const Viewer = () => {
  const [expandedEpics, setExpandedEpics] = useState(new Set());
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedService, setSelectedService] = useState("");
  const [selectedServiceDetails, setSelectedServiceDetails] = useState(null);
  const [showServiceModal, setShowServiceModal] = useState(false);
  const [showTeamModal, setShowTeamModal] = useState(false);
  const [showSprintModal, setShowSprintModal] = useState(false);
  const [language, setLanguage] = useState("mn");
  const [sprintRoleFilter, setSprintRoleFilter] = useState(null);
  const contentRef = useRef(null); // for PDF capture
  const t = (mn, eng) => (language === "mn" ? mn : eng);

  // ========== PDF Download ==========
  const downloadPDF = () => {
    // Close any open modals
    setShowServiceModal(false);
    setShowTeamModal(false);
    setShowSprintModal(false);

    // Store current expanded state
    const currentExpanded = new Set(expandedEpics);
    // Expand all epics
    const allEpicIds = projectData.epics.map((e) => e.id);
    setExpandedEpics(new Set(allEpicIds));

    // Wait for re-render, then capture
    setTimeout(() => {
      const input = contentRef.current;
      if (!input) return;

      // Temporarily set overflow to visible to capture full content
      const container = document.querySelector(".container");
      const originalOverflow = container?.style.overflow;
      if (container) container.style.overflow = "visible";

      html2canvas(input, {
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: "#ffffff",
      })
        .then((canvas) => {
          // Restore overflow
          if (container) container.style.overflow = originalOverflow || "";

          // Restore expanded state
          setExpandedEpics(currentExpanded);

          const imgData = canvas.toDataURL("image/png");
          const pdf = new jsPDF("p", "mm", "a4");
          const pdfWidth = pdf.internal.pageSize.getWidth();
          const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
          let heightLeft = pdfHeight;
          let position = 0;
          const pageHeight = pdf.internal.pageSize.getHeight();

          pdf.addImage(imgData, "PNG", 0, position, pdfWidth, pdfHeight);
          heightLeft -= pageHeight;

          while (heightLeft > 0) {
            position = heightLeft - pdfHeight;
            pdf.addPage();
            pdf.addImage(imgData, "PNG", 0, position, pdfWidth, pdfHeight);
            heightLeft -= pageHeight;
          }

          pdf.save(`${projectData.project.replace(/\s+/g, "_")}_plan.pdf`);
        })
        .catch((err) => {
          console.error("PDF generation error:", err);
          // Restore expanded state even on error
          setExpandedEpics(currentExpanded);
        });
    }, 200); // give time for re-render
  };
  // ========== Helpers ==========

  const calculateStats = () => {
    let totalStoryPoints = 0;
    let totalTasks = 0;
    let totalOriginalHours = 0;
    let totalRealisticHours = 0;

    projectData.epics.forEach((epic) => {
      epic.user_stories.forEach((story) => {
        totalStoryPoints += story.story_points;
        totalTasks += story.tasks.length;
        story.tasks.forEach((task) => {
          totalOriginalHours +=
            task.original_hours || task.estimated_hours || 0;
          totalRealisticHours +=
            task.realistic_hours || task.estimated_hours || 0;
        });
      });
    });

    return {
      totalStoryPoints,
      totalTasks,
      totalOriginalHours,
      totalRealisticHours,
    };
  };

  const getPriorityClass = (priority) => {
    switch (priority) {
      case "Critical":
        return "priority-critical";
      case "High":
        return "priority-high";
      default:
        return "priority-medium";
    }
  };

  const handleServiceClick = (service) => {
    setSelectedServiceDetails(service);
    setShowServiceModal(true);
  };

  const filterEpics = () => {
    return projectData.epics.filter((epic) => {
      const matchesSearch =
        searchTerm === "" ||
        (language === "mn"
          ? epic.title.mn.toLowerCase().includes(searchTerm.toLowerCase()) ||
            epic.domain.mn.toLowerCase().includes(searchTerm.toLowerCase())
          : epic.title.eng.toLowerCase().includes(searchTerm.toLowerCase()) ||
            epic.domain.eng.toLowerCase().includes(searchTerm.toLowerCase()));
      const matchesService =
        selectedService === "" ||
        epic.user_stories.some((story) => story.service === selectedService);
      return matchesSearch && matchesService;
    });
  };

  const stats = calculateStats();
  const filteredEpics = filterEpics();
  const team = projectData.team;

  // ========== Sprint planning helpers ==========

  const calculateTeamCapacityPerSprint = () => {
    const totalDevs = projectData.team.roles.reduce(
      (sum, r) => sum + r.count,
      0,
    );
    const effectiveHoursPerDevPerDay = 6;
    const daysPerSprint = 10;
    return totalDevs * effectiveHoursPerDevPerDay * daysPerSprint;
  };

  const getRoleHoursSummary = () => {
    const roleHours = {};
    projectData.epics.forEach((epic) => {
      epic.user_stories.forEach((story) => {
        story.tasks.forEach((task) => {
          const role = task.suggested_role;
          const hours = task.realistic_hours || task.estimated_hours || 0;
          if (role && hours > 0) {
            roleHours[role] = (roleHours[role] || 0) + hours;
          }
        });
      });
    });
    return roleHours;
  };

  const generateSprints = () => {
    const allTasks = [];
    projectData.epics.forEach((epic) => {
      epic.user_stories.forEach((story) => {
        story.tasks.forEach((task) => {
          const hours = task.realistic_hours || task.estimated_hours || 0;
          if (hours > 0) {
            allTasks.push({
              epicId: epic.id,
              epicPriority: epic.priority,
              epicTitle: epic.title[language],
              storyId: story.id,
              taskName: task.name,
              hours,
              role: task.suggested_role,
            });
          }
        });
      });
    });

    const priorityOrder = { Critical: 0, High: 1, Medium: 2 };
    allTasks.sort((a, b) => {
      const orderA = priorityOrder[a.epicPriority] ?? 3;
      const orderB = priorityOrder[b.epicPriority] ?? 3;
      return orderA - orderB;
    });

    const capacityPerSprint = calculateTeamCapacityPerSprint();
    const sprints = [];
    let currentSprint = {
      number: 1,
      totalHours: 0,
      tasks: [],
      epics: new Set(),
    };
    let remainingCapacity = capacityPerSprint;

    for (const task of allTasks) {
      if (task.hours <= remainingCapacity) {
        currentSprint.totalHours += task.hours;
        remainingCapacity -= task.hours;
        currentSprint.tasks.push(task);
        currentSprint.epics.add(task.epicId);
      } else {
        if (currentSprint.tasks.length > 0) {
          sprints.push({
            number: currentSprint.number,
            totalHours: currentSprint.totalHours,
            capacity: capacityPerSprint,
            remaining: capacityPerSprint - currentSprint.totalHours,
            tasks: currentSprint.tasks,
            epics: Array.from(currentSprint.epics),
          });
        }
        currentSprint = {
          number: currentSprint.number + 1,
          totalHours: task.hours,
          tasks: [task],
          epics: new Set([task.epicId]),
        };
        remainingCapacity = capacityPerSprint - task.hours;
      }
    }
    if (currentSprint.tasks.length > 0) {
      sprints.push({
        number: currentSprint.number,
        totalHours: currentSprint.totalHours,
        capacity: capacityPerSprint,
        remaining: capacityPerSprint - currentSprint.totalHours,
        tasks: currentSprint.tasks,
        epics: Array.from(currentSprint.epics),
      });
    }
    return sprints;
  };

  // ========== Render ==========

  return (
    <div className="app">
      <div className="container" ref={contentRef}>
        {/* Header */}
        <div className="header">
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "12px",
            }}
          >
            <h1 className="project-title">{projectData.project}</h1>
            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <button
                className="lang-toggle"
                onClick={() => setLanguage(language === "mn" ? "eng" : "mn")}
              >
                {language === "mn" ? "🇬🇧 English" : "🇲🇳 Монгол"}
              </button>

              <button className="pdf-button" onClick={downloadPDF}>
                📄 {t("PDF татах", "Download PDF")}
              </button>
            </div>
          </div>
          <div className="project-meta">
            <span className="badge">
              {t(
                `Верс ${projectData.version}`,
                `Version ${projectData.version}`,
              )}
            </span>
            <span className="badge">
              {projectData.total_services} {t("Микросервис", "Microservices")}
            </span>
            <span className="badge">
              {projectData.epics.length} {t("Epic", "Epics")}
            </span>
            <span
              className="badge clickable"
              onClick={() => setShowTeamModal(true)}
            >
              {t("Баг", "Team")}
            </span>
            <span
              className="badge clickable"
              onClick={() => setShowSprintModal(true)}
            >
              {t("Sprint төлөвлөгөө", "Sprint Planning")}
            </span>
          </div>
          {projectData.effort_type && (
            <div className="effort-note">
              ⏱️ {t("Хүчин чадлын төрөл:", "Effort type:")}{" "}
              <strong>{projectData.effort_type}</strong>{" "}
              {t("(цаг = 1 хөгжүүлэгч)", "(hours = 1 developer)")}
            </div>
          )}
        </div>

        {/* Plan Overview */}
        {projectData.plan_overview && (
          <div className="plan-overview-card">
            <div className="overview-grid">
              <div className="overview-section">
                <h4>{t("🎯 Үндсэн зорилго", "🎯 Main Goals")}</h4>
                <ul>
                  {projectData.plan_overview.main_goals[language].map(
                    (goal, idx) => (
                      <li key={idx}>{goal}</li>
                    ),
                  )}
                </ul>
              </div>
              <div className="overview-section">
                <h4>{t("⚙️ Зарчмууд", "⚙️ Principles")}</h4>
                <ul>
                  {projectData.plan_overview.principles[language].map(
                    (principle, idx) => (
                      <li key={idx}>{principle}</li>
                    ),
                  )}
                </ul>
              </div>
              <div className="overview-section">
                <h4>{t("✅ Хүлээн авах шалгуур", "✅ Acceptance Criteria")}</h4>
                <ul>
                  {projectData.plan_overview.acceptance_criteria[language].map(
                    (criteria, idx) => (
                      <li key={idx}>{criteria}</li>
                    ),
                  )}
                </ul>
              </div>
            </div>
          </div>
        )}

        {/* Stats Cards */}
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-number">{stats.totalStoryPoints}</div>
            <div className="stat-label">
              {t("Нийт story point", "Total Story Points")}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-number">{stats.totalTasks}</div>
            <div className="stat-label">
              {t("Нийт даалгавар", "Total Tasks")}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-number">{stats.totalOriginalHours}</div>
            <div className="stat-label">
              {t("Шахуу цаг", "Original Hours (optimistic)")}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-number">{stats.totalRealisticHours}</div>
            <div className="stat-label">
              {t("Бодит цаг", "Realistic Hours")}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-number">
              {
                projectData.epics.filter((e) => e.priority === "Critical")
                  .length
              }
            </div>
            <div className="stat-label">
              {t("Чухал Epic", "Critical Epics")}
            </div>
          </div>
        </div>

        {/* Search and Filter */}
        <div className="filters-section">
          <input
            type="text"
            placeholder={t("Epic хайх...", "Search epics...")}
            className="search-input"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          <select
            className="service-filter"
            value={selectedService}
            onChange={(e) => setSelectedService(e.target.value)}
          >
            <option value="">{t("Бүх сервис", "All Services")}</option>
            {projectData.services.map((service) => (
              <option key={service.name} value={service.name}>
                {service.name}
              </option>
            ))}
          </select>
        </div>

        {/* Team Modal */}
        {showTeamModal && (
          <div
            className="modal-overlay"
            onClick={() => setShowTeamModal(false)}
          >
            <div
              className="modal-content team-modal"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-header">
                <h2>{t("👥 Багийн бүрэлдэхүүн", "👥 Team")}</h2>
                <button
                  className="modal-close"
                  onClick={() => setShowTeamModal(false)}
                >
                  ×
                </button>
              </div>
              <div className="modal-body">
                <div className="service-detail-section">
                  <h4>
                    {t("Үүрэг ба хариуцлага", "Roles & Responsibilities")}
                  </h4>
                  <table className="team-table">
                    <thead>
                      <tr>
                        <th>{t("Үүрэг", "Role")}</th>
                        <th>{t("Тоо", "Count")}</th>
                        <th>{t("Хариуцлага", "Responsibility")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {team.roles.map((role, idx) => (
                        <tr key={idx}>
                          <td>
                            <strong>{role.role}</strong>
                          </td>
                          <td>{role.count}</td>
                          <td>{role.responsibility}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="service-detail-section">
                  <h4>
                    {t("📊 Ачаалал ба хүчин чадал", "📊 Workload & Capacity")}
                  </h4>
                  {(() => {
                    const roleHours = getRoleHoursSummary();
                    const totalDevs = team.roles.reduce(
                      (sum, r) => sum + r.count,
                      0,
                    );
                    const hoursPerDevPerSprint = 10 * 6;
                    const totalCapacityPerSprint =
                      totalDevs * hoursPerDevPerSprint;
                    const totalRealisticHours = stats.totalRealisticHours;
                    const requiredSprints = Math.ceil(
                      totalRealisticHours / totalCapacityPerSprint,
                    );
                    return (
                      <>
                        <div className="capacity-stats">
                          <div className="capacity-item">
                            <strong>
                              {t("Нийт бодит цаг:", "Total realistic hours:")}
                            </strong>{" "}
                            {totalRealisticHours} hrs
                          </div>
                          <div className="capacity-item">
                            <strong>{t("Багийн хэмжээ:", "Team size:")}</strong>{" "}
                            {totalDevs} {t("хөгжүүлэгч", "developers")}
                          </div>
                          <div className="capacity-item">
                            <strong>
                              {t(
                                "Sprint-ийн хүчин чадал (2 долоо хоног):",
                                "Capacity per sprint (2 weeks):",
                              )}
                            </strong>{" "}
                            {totalCapacityPerSprint} hrs
                            <span className="capacity-note">
                              {" "}
                              ({t("үндэслэсэн", "based on")}{" "}
                              {hoursPerDevPerSprint}{" "}
                              {t("ц/хөгжүүлэгч/sprint", "hrs/dev/sprint")})
                            </span>
                          </div>
                          <div className="capacity-item">
                            <strong>
                              {t(
                                "Шаардлагатай sprint-ийн тоо:",
                                "Estimated sprints needed:",
                              )}
                            </strong>{" "}
                            {requiredSprints} sprints
                          </div>
                        </div>
                        <h4>
                          {t(
                            "Үүрэг дээр суурилсан ачаалал (бодит цаг)",
                            "Role‑based workload (realistic hours)",
                          )}
                        </h4>
                        <div className="role-workload">
                          {Object.entries(roleHours).map(([role, hours]) => {
                            const percentage = (
                              (hours / totalRealisticHours) *
                              100
                            ).toFixed(1);
                            return (
                              <div key={role} className="workload-row">
                                <div className="workload-label">{role}</div>
                                <div className="workload-bar-container">
                                  <div
                                    className="workload-bar"
                                    style={{ width: `${percentage}%` }}
                                  />
                                </div>
                                <div className="workload-hours">
                                  {hours} hrs ({percentage}%)
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Sprint Planning Modal */}
        {showSprintModal && (
          <div
            className="modal-overlay"
            onClick={() => setShowSprintModal(false)}
          >
            <div
              className="modal-content sprint-modal"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-header">
                <h2>
                  {t(
                    "Sprint төлөвлөгөө ба хүчин чадал",
                    "Sprint Planning & Capacity",
                  )}
                </h2>
                <button
                  className="modal-close"
                  onClick={() => setShowSprintModal(false)}
                >
                  ×
                </button>
              </div>
              <div className="modal-body">
                {(() => {
                  const generatedSprints = generateSprints();
                  const capacityPerSprint = calculateTeamCapacityPerSprint();
                  const roleHours = getRoleHoursSummary();
                  const totalRealisticHours = stats.totalRealisticHours;

                  // Apply role filter
                  const filteredSprints = generatedSprints.map((sprint) => {
                    const filteredTasks = sprintRoleFilter
                      ? sprint.tasks.filter(
                          (task) => task.role === sprintRoleFilter,
                        )
                      : sprint.tasks;
                    const filteredTotalHours = filteredTasks.reduce(
                      (sum, t) => sum + t.hours,
                      0,
                    );
                    return {
                      ...sprint,
                      tasks: filteredTasks,
                      totalHours: filteredTotalHours,
                    };
                  });

                  const filteredTotalHours = filteredSprints.reduce(
                    (sum, s) => sum + s.totalHours,
                    0,
                  );
                  const filteredTaskCount = filteredSprints.reduce(
                    (sum, s) => sum + s.tasks.length,
                    0,
                  );

                  return (
                    <>
                      {/* Filter badge */}
                      {sprintRoleFilter && (
                        <div className="filter-badge">
                          <span>
                            {t("Шүүлтүүр:", "Filter:")}{" "}
                            <strong>{sprintRoleFilter}</strong>
                          </span>
                          <button onClick={() => setSprintRoleFilter(null)}>
                            ✕
                          </button>
                        </div>
                      )}

                      {/* Summary Cards */}
                      <div className="sprint-summary-grid">
                        <div className="summary-card">
                          <div className="summary-number">
                            {filteredTotalHours}
                          </div>
                          <div className="summary-label">
                            {t("Нийт бодит цаг", "Total Realistic Hours")}
                          </div>
                        </div>
                        <div className="summary-card">
                          <div className="summary-number">
                            {capacityPerSprint}
                          </div>
                          <div className="summary-label">
                            {t(
                              "Багийн хүчин чадал / Sprint (ц)",
                              "Team Capacity / Sprint (hrs)",
                            )}
                          </div>
                        </div>
                        <div className="summary-card">
                          <div className="summary-number">
                            {filteredSprints.length}
                          </div>
                          <div className="summary-label">
                            {t(
                              "Үүсгэгдсэн sprint-ийн тоо",
                              "Generated Sprints",
                            )}
                          </div>
                        </div>
                        <div className="summary-card">
                          <div className="summary-number">
                            {filteredTaskCount}
                          </div>
                          <div className="summary-label">
                            {t("Даалгаврын тоо", "Task count")}
                          </div>
                        </div>
                      </div>

                      {/* Role Workload Distribution (clickable) */}
                      <div className="service-detail-section">
                        <h4>
                          {t(
                            "📊 Үүрэг бүрийн цаг ба ачааллын хуваарилалт",
                            "📊 Hours per Role & Workload Distribution",
                          )}
                        </h4>
                        <div className="role-workload">
                          {Object.entries(roleHours).map(([role, hours]) => {
                            const percentage = (
                              (hours / totalRealisticHours) *
                              100
                            ).toFixed(1);
                            const isActive = sprintRoleFilter === role;
                            return (
                              <div
                                key={role}
                                className={`workload-row ${isActive ? "active-filter" : ""}`}
                                onClick={() =>
                                  setSprintRoleFilter(isActive ? null : role)
                                }
                                style={{ cursor: "pointer" }}
                              >
                                <div className="workload-label">{role}</div>
                                <div className="workload-bar-container">
                                  <div
                                    className="workload-bar"
                                    style={{ width: `${percentage}%` }}
                                  />
                                </div>
                                <div className="workload-hours">
                                  {hours} hrs ({percentage}%)
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Sprint Timeline */}
                      <div className="service-detail-section">
                        <h4>
                          {t(
                            "📋 Үүсгэгдсэн sprint-үүд (эрэмбээр)",
                            "📋 Generated Sprints (by priority)",
                          )}
                        </h4>
                        <div className="sprint-timeline">
                          {filteredSprints.map((sprint) => {
                            const capacityPercentage = (
                              (sprint.totalHours / capacityPerSprint) *
                              100
                            ).toFixed(1);
                            const isOverCapacity =
                              sprint.totalHours > capacityPerSprint;
                            return (
                              <div key={sprint.number} className="sprint-item">
                                <div className="sprint-header">
                                  <span className="sprint-name">
                                    {t("Sprint", "Sprint")} {sprint.number}
                                  </span>
                                  <span className="sprint-hours">
                                    {sprint.totalHours} hrs /{" "}
                                    {capacityPerSprint} hrs
                                    {isOverCapacity && (
                                      <span className="over-capacity">
                                        {" "}
                                        (
                                        {t(
                                          "хүчин чадлаас хэтэрсэн",
                                          "over capacity",
                                        )}
                                        )
                                      </span>
                                    )}
                                  </span>
                                </div>
                                <div className="sprint-remaining">
                                  {t("Үлдэгдэл:", "Remaining:")}{" "}
                                  {sprint.remaining} hrs
                                </div>
                                <div className="capacity-bar-container">
                                  <div
                                    className={`capacity-bar ${isOverCapacity ? "over" : ""}`}
                                    style={{
                                      width: `${Math.min(100, capacityPercentage)}%`,
                                    }}
                                  />
                                </div>
                                <div className="sprint-epics">
                                  <strong>{t("Epic-үүд:", "Epics:")}</strong>{" "}
                                  {sprint.epics.join(", ")}
                                </div>
                                <details className="sprint-details">
                                  <summary>
                                    {t("Даалгавруудыг харуулах", "Show tasks")}{" "}
                                    ({sprint.tasks.length})
                                  </summary>
                                  <ul className="sprint-task-list">
                                    {sprint.tasks
                                      .slice(0, 15)
                                      .map((task, i) => (
                                        <li key={i}>
                                          <span className="task-name-inline">
                                            <strong>{task.epicId}</strong> –{" "}
                                            {task.taskName}
                                          </span>
                                          <span className="task-meta-inline">
                                            <span className="task-role-inline">
                                              (
                                              {task.role ||
                                                t("томилоогүй", "unassigned")}
                                              )
                                            </span>
                                            <span className="task-hours-inline">
                                              {task.hours}h
                                            </span>
                                          </span>
                                        </li>
                                      ))}
                                    {sprint.tasks.length > 15 && (
                                      <li>
                                        ... {t("болон", "and")}{" "}
                                        {sprint.tasks.length - 15}{" "}
                                        {t("нэмэлт даалгавар", "more tasks")}
                                      </li>
                                    )}
                                  </ul>
                                </details>
                              </div>
                            );
                          })}
                        </div>
                        <div className="sprint-note">
                          ℹ️{" "}
                          {t(
                            "Sprint-үүд нь даалгаврын эрэмбэ (Critical → High → Medium) болон багийн хүчин чадлаар автоматаар үүсгэгдсэн. Бодит төлөвлөгөөнд хамаарал болон бусад хүчин зүйлсийг харгалзан тохируулна.",
                            "Sprints are automatically generated based on task priority (Critical → High → Medium) and team capacity. Real planning may adjust for dependencies and other factors.",
                          )}
                        </div>
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>
          </div>
        )}

        {/* Services Grid */}
        <div className="services-section">
          <h3>
            🔧 {t("Микросервис архитектур", "Microservices Architecture")}
          </h3>
          <div className="services-grid">
            {projectData.services.map((service) => (
              <div
                key={service.name}
                className={`service-card ${selectedService === service.name ? "active" : ""}`}
                onClick={() => handleServiceClick(service)}
              >
                <div className="service-name">{service.name}</div>
                <div className="service-description-preview">
                  {language === "mn"
                    ? service.description.mn.substring(0, 60)
                    : service.description.eng.substring(0, 60)}
                  ...
                </div>
                <div className="service-tech">
                  {service.tech_stack.slice(0, 3).join(" • ")}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Service Details Modal */}
        {showServiceModal && selectedServiceDetails && (
          <div
            className="modal-overlay"
            onClick={() => setShowServiceModal(false)}
          >
            <div className="modal-content" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <h2>{selectedServiceDetails.name}</h2>
                <button
                  className="modal-close"
                  onClick={() => setShowServiceModal(false)}
                >
                  ×
                </button>
              </div>
              <div className="modal-body">
                <div className="service-detail-section">
                  <h4>{t("Тайлбар", "Description")}</h4>
                  <p>
                    {language === "mn"
                      ? selectedServiceDetails.description.mn
                      : selectedServiceDetails.description.eng}
                  </p>
                </div>
                <div className="service-detail-section">
                  <h4>{t("Үүрэг", "Responsibilities")}</h4>
                  <div className="responsibilities-grid">
                    <div className="responsibilities-mn">
                      <ul>
                        {(language === "mn"
                          ? selectedServiceDetails.responsibilities.mn
                          : selectedServiceDetails.responsibilities.eng
                        ).map((resp, idx) => (
                          <li key={idx}>{resp}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
                <div className="service-detail-section">
                  <h4>{t("Технологийн стек", "Tech Stack")}</h4>
                  <div className="tech-stack">
                    {selectedServiceDetails.tech_stack.map((tech, idx) => (
                      <span key={idx} className="tech-tag">
                        {tech}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Epics List */}
        <div className="epics-section">
          <h2 className="epics-title">
            📋 {t("Төслийн Epic-үүд", "Project Epics")}
          </h2>
          {filteredEpics.map((epic) => {
            const priorityClass = getPriorityClass(epic.priority);
            const isExpanded = expandedEpics.has(epic.id);
            return (
              <div key={epic.id} className="epic-card">
                <div
                  className="epic-header"
                  onClick={() => {
                    const newExpanded = new Set(expandedEpics);
                    if (newExpanded.has(epic.id)) newExpanded.delete(epic.id);
                    else newExpanded.add(epic.id);
                    setExpandedEpics(newExpanded);
                  }}
                >
                  <div className="epic-title-section">
                    <div className="epic-id">{epic.id}</div>
                    <div className="epic-title">
                      {language === "mn" ? epic.title.mn : epic.title.eng}
                    </div>
                    <div className="epic-domain">
                      {language === "mn" ? epic.domain.mn : epic.domain.eng}
                    </div>
                    {epic.assigned_roles && (
                      <div className="epic-roles">
                        👥 {epic.assigned_roles.join(", ")}
                      </div>
                    )}
                  </div>
                  <div className="epic-meta">
                    <span className={`priority-badge ${priorityClass}`}>
                      {epic.priority}
                    </span>
                    <span className="expand-icon">
                      {isExpanded ? "▼" : "▶"}
                    </span>
                  </div>
                </div>

                {isExpanded && (
                  <div className="epic-body">
                    {epic.description && (
                      <div className="epic-description-container">
                        <p className="epic-description">
                          {language === "mn"
                            ? epic.description.mn
                            : epic.description.eng}
                        </p>
                      </div>
                    )}

                    {epic.user_stories.length > 0 ? (
                      epic.user_stories.map((story) => (
                        <div key={story.id} className="user-story">
                          <div className="story-header">
                            <div className="story-title">
                              {language === "mn"
                                ? story.title.mn
                                : story.title.eng}
                              <span className="story-title-eng">
                                (
                                {language === "mn"
                                  ? story.title.eng
                                  : story.title.mn}
                                )
                              </span>
                            </div>
                            {story.description && (
                              <div className="story-description">
                                {language === "mn"
                                  ? story.description.mn
                                  : story.description.eng}
                              </div>
                            )}
                          </div>
                          <div className="story-meta">
                            <span className="story-points">
                              📊 {story.story_points} story points
                            </span>
                            <span className="story-service">
                              🔧 {t("Сервис:", "Service:")} {story.service}
                            </span>
                          </div>

                          <div className="tasks-header">
                            {t("Даалгаврууд:", "Tasks:")}
                          </div>
                          <ul className="tasks-list">
                            {story.tasks.map((task, idx) => (
                              <li key={idx} className="task-item">
                                <div className="task-info">
                                  <span className="task-name">{task.name}</span>
                                  {task.description && (
                                    <span className="task-description">
                                      {task.description}
                                    </span>
                                  )}
                                  {task.suggested_role && (
                                    <span className="task-role">
                                      🎯 {task.suggested_role}
                                    </span>
                                  )}
                                </div>
                                <div className="task-hours">
                                  {task.original_hours && (
                                    <span className="original-hours">
                                      opt: {task.original_hours}h
                                    </span>
                                  )}
                                  <span className="realistic-hours">
                                    ⏱{" "}
                                    {task.realistic_hours ||
                                      task.estimated_hours}{" "}
                                    hrs
                                  </span>
                                </div>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))
                    ) : (
                      <div className="empty-state">
                        {t(
                          "Энэ epic-д хэрэглэгчийн түүх байхгүй",
                          "No user stories defined yet for this epic",
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          {filteredEpics.length === 0 && (
            <div className="empty-state">
              {t(
                "Таны шүүлтүүрт тохирох epic олдсонгүй",
                "No epics found matching your filters",
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Viewer;
