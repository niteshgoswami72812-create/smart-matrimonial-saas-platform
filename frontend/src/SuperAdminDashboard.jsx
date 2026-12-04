
import { useCallback, useEffect, useMemo, useState } from "react";
import api from "./api";
import "./SuperAdminDashboard.css";

const STATUS_OPTIONS = [
  { value: "pending", label: "Pending" },
  { value: "active", label: "Active" },
  { value: "expired", label: "Expired" },
  { value: "cancelled", label: "Cancelled" },
];

function getList(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  return [];
}

function getErrorMessage(error) {
  return (
    error.response?.data?.detail ||
    error.response?.data?.error ||
    error.message ||
    "Something went wrong. Please try again."
  );
}

function formatDate(value) {
  if (!value) return "—";

  const date = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00`)
    : new Date(value);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function toDateInputValue(value) {
  return value ? String(value).slice(0, 10) : "";
}

function formatPrice(value) {
  if (value === null || value === undefined || value === "") {
    return "—";
  }

  const amount = Number(value);

  if (!Number.isFinite(amount)) return String(value);

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(amount);
}

function StatCard({ icon, label, value, description }) {
  return (
    <div className="sa-stat-card">
      <div className="sa-stat-top">
        <span className="sa-stat-icon">{icon}</span>
        <span className="sa-stat-label">{label}</span>
      </div>

      <h2>{value}</h2>
      <p>{description}</p>
    </div>
  );
}

function StatusBadge({ status }) {
  const normalized = String(status || "pending").toLowerCase();

  return (
    <span className={`sa-status sa-status-${normalized}`}>
      {normalized}
    </span>
  );
}

function SuperAdminDashboard({ username, onLogout }) {
  const [dashboardInfo, setDashboardInfo] = useState(null);
  const [subscriptions, setSubscriptions] = useState([]);
  const [subscriptionPlans, setSubscriptionPlans] = useState([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionMessage, setActionMessage] = useState("");

  const [updatingId, setUpdatingId] = useState(null);
  const [draftStatuses, setDraftStatuses] = useState({});

  // Plan price editing states.
  const [planPriceDrafts, setPlanPriceDrafts] = useState({});
  const [planPriceErrors, setPlanPriceErrors] = useState({});
  const [updatingPlanId, setUpdatingPlanId] = useState(null);

  // Subscription editing states.
  const [editingSubscription, setEditingSubscription] = useState(null);

  const [editForm, setEditForm] = useState({
    plan_id: "",
    status: "pending",
    start_date: "",
    end_date: "",
  });

  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState("");

  const [activeSection, setActiveSection] = useState("overview");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  // Load dashboard, subscriptions and plans.
  const loadDashboard = useCallback(async (showLoader = true) => {
    if (showLoader) {
      setLoading(true);
    } else {
      setRefreshing(true);
    }

    setError("");
    setActionError("");
    setActionMessage("");

    try {
      const [dashboardResponse, subscriptionsResponse] =
        await Promise.all([
          api.get("/api/accounts/super-admin/dashboard/"),
          api.get("/api/accounts/super-admin/subscriptions/"),
        ]);

      const subscriptionList = getList(subscriptionsResponse.data);

      setDashboardInfo(dashboardResponse.data || {});
      setSubscriptions(subscriptionList);

      setDraftStatuses(
        Object.fromEntries(
          subscriptionList.map((item) => [
            String(item.id),
            String(item.status || "pending").toLowerCase(),
          ]),
        ),
      );

      // Load subscription plans.
      try {
        const plansResponse = await api.get(
          "/api/accounts/super-admin/subscription-plans/"
        );

        const planList = getList(plansResponse.data);

        setSubscriptionPlans(planList);

        setPlanPriceDrafts(
          Object.fromEntries(
            planList.map((plan) => [
              String(plan.id),
              String(plan.price ?? ""),
            ]),
          ),
        );

        setPlanPriceErrors({});
      } catch (planError) {
        setSubscriptionPlans([]);
        setPlanPriceDrafts({});

        setActionError(
          `Subscription plans could not be loaded: ${getErrorMessage(planError)}`
        );
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard(true);
  }, [loadDashboard]);

  // Calculate subscription counts.
  const stats = useMemo(() => {
    const count = (status) =>
      subscriptions.filter(
        (item) =>
          String(item.status || "").toLowerCase() === status,
      ).length;

    return {
      total: subscriptions.length,
      active: count("active"),
      pending: count("pending"),
      ended: count("expired") + count("cancelled"),
    };
  }, [subscriptions]);

  // Search and filter subscriptions.
  const filteredSubscriptions = useMemo(() => {
    const query = search.trim().toLowerCase();

    return subscriptions.filter((item) => {
      const matchesSearch =
        !query ||
        String(item.user || "").toLowerCase().includes(query) ||
        String(item.tenant || "").toLowerCase().includes(query) ||
        String(item.plan || "").toLowerCase().includes(query);

      const matchesStatus =
        statusFilter === "all" ||
        String(item.status || "").toLowerCase() === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [subscriptions, search, statusFilter]);

  // Existing subscription status update.
  const handleStatusUpdate = async (subscription) => {
    const id = String(subscription.id);
    const nextStatus = draftStatuses[id] || subscription.status;

    if (!subscription.id || nextStatus === subscription.status) {
      return;
    }

    const confirmed = window.confirm(
      `Change subscription #${subscription.id} status to ${nextStatus}?`,
    );

    if (!confirmed) return;

    setUpdatingId(id);
    setActionError("");
    setActionMessage("");

    try {
      const response = await api.patch(
        `/api/accounts/super-admin/subscriptions/${subscription.id}/status/`,
        { status: nextStatus },
      );

      const updatedData = response.data || {};

      setSubscriptions((previous) =>
        previous.map((item) =>
          String(item.id) === id
            ? { ...item, ...updatedData }
            : item,
        ),
      );

      setDraftStatuses((previous) => ({
        ...previous,
        [id]: updatedData.status || nextStatus,
      }));

      setActionMessage(
        updatedData.message ||
          "Subscription status updated successfully.",
      );
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setUpdatingId(null);
    }
  };

  // Open edit subscription modal.
  const handleOpenEdit = (subscription) => {
    const matchedPlan =
      subscriptionPlans.find(
        (plan) => String(plan.id) === String(subscription.plan_id)
      ) ||
      subscriptionPlans.find(
        (plan) =>
          String(plan.name || "").toLowerCase() ===
          String(subscription.plan || "").toLowerCase()
      );

    setEditingSubscription(subscription);

    setEditForm({
      plan_id: matchedPlan ? String(matchedPlan.id) : "",
      status: String(subscription.status || "pending").toLowerCase(),
      start_date: toDateInputValue(subscription.start_date),
      end_date: toDateInputValue(subscription.end_date),
    });

    setEditError("");

    if (subscriptionPlans.length === 0) {
      setEditError(
        "Subscription plans are not available. Please refresh and try again."
      );
    } else if (!matchedPlan) {
      setEditError("Please select a subscription plan.");
    }
  };

  // Close edit subscription modal.
  const handleCloseEdit = () => {
    if (savingEdit) return;

    setEditingSubscription(null);
    setEditError("");
  };

  // Handle subscription edit form changes.
  const handleEditChange = (event) => {
    const { name, value } = event.target;

    setEditForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  // Save subscription edits.
  const handleSaveEdit = async (event) => {
    event.preventDefault();

    if (!editingSubscription) return;

    setEditError("");
    setActionError("");
    setActionMessage("");

    if (!editForm.plan_id) {
      setEditError("Please select a subscription plan.");
      return;
    }

    if (!editForm.start_date || !editForm.end_date) {
      setEditError("Please select both subscription dates.");
      return;
    }

    if (editForm.end_date < editForm.start_date) {
      setEditError("End date cannot be earlier than start date.");
      return;
    }

    const id = String(editingSubscription.id);

    const payload = {
      plan_id: Number(editForm.plan_id),
      status: editForm.status,
      start_date: editForm.start_date,
      end_date: editForm.end_date,
    };

    setSavingEdit(true);

    try {
      const response = await api.patch(
        `/api/accounts/super-admin/subscriptions/${id}/edit/`,
        payload,
      );

      const updatedData = response.data || {};

      setSubscriptions((previous) =>
        previous.map((item) =>
          String(item.id) === id
            ? { ...item, ...updatedData }
            : item,
        ),
      );

      setDraftStatuses((previous) => ({
        ...previous,
        [id]: updatedData.status || editForm.status,
      }));

      setEditingSubscription(null);

      setActionMessage(
        updatedData.message || "Subscription updated successfully.",
      );
    } catch (err) {
      setEditError(getErrorMessage(err));
    } finally {
      setSavingEdit(false);
    }
  };

  // Handle plan price input.
  const handlePlanPriceChange = (planId, value) => {
    const id = String(planId);

    setPlanPriceDrafts((previous) => ({
      ...previous,
      [id]: value,
    }));

    setPlanPriceErrors((previous) => ({
      ...previous,
      [id]: "",
    }));
  };

  // Update subscription plan price.
  const handleSavePlanPrice = async (plan) => {
    const id = String(plan.id);

    const rawPrice = String(
      planPriceDrafts[id] ?? plan.price ?? ""
    ).trim();

    // Validate price format.
    if (!/^\d+(\.\d{1,2})?$/.test(rawPrice)) {
      setPlanPriceErrors((previous) => ({
        ...previous,
        [id]: "Enter a valid price with maximum 2 decimal places.",
      }));
      return;
    }

    const numericPrice = Number(rawPrice);

    if (
      !Number.isFinite(numericPrice) ||
      numericPrice < 0 ||
      numericPrice > 99999999.99
    ) {
      setPlanPriceErrors((previous) => ({
        ...previous,
        [id]: "Price must be between 0 and 99999999.99.",
      }));
      return;
    }

    if (numericPrice === Number(plan.price)) {
      setPlanPriceErrors((previous) => ({
        ...previous,
        [id]: "No price change detected.",
      }));
      return;
    }

    const confirmed = window.confirm(
      `Update ${plan.name} plan price from ${formatPrice(plan.price)} to ${formatPrice(rawPrice)}?\n\nThis is a plan-level price change.`
    );

    if (!confirmed) return;

    setUpdatingPlanId(id);
    setActionError("");
    setActionMessage("");

    setPlanPriceErrors((previous) => ({
      ...previous,
      [id]: "",
    }));

    try {
      const response = await api.patch(
        `/api/accounts/super-admin/subscription-plans/${plan.id}/price/`,
        {
          price: rawPrice,
        },
      );

      const updatedData = response.data || {};
      const updatedPrice = updatedData.price ?? rawPrice;

      // Update plan list.
      setSubscriptionPlans((previous) =>
        previous.map((item) =>
          String(item.id) === id
            ? { ...item, ...updatedData }
            : item,
        ),
      );

      // Update price input.
      setPlanPriceDrafts((previous) => ({
        ...previous,
        [id]: String(updatedPrice),
      }));

      // Update displayed prices for subscriptions using this plan.
      setSubscriptions((previous) =>
        previous.map((item) => {
          const samePlanId =
            item.plan_id !== undefined &&
            item.plan_id !== null &&
            String(item.plan_id) === id;

          const samePlanName =
            String(item.plan || "").trim().toLowerCase() ===
            String(plan.name || "").trim().toLowerCase();

          return samePlanId || samePlanName
            ? { ...item, price: updatedPrice }
            : item;
        }),
      );

      setActionMessage(
        updatedData.message ||
          `${plan.name} plan price updated successfully.`
      );
    } catch (err) {
      setPlanPriceErrors((previous) => ({
        ...previous,
        [id]: getErrorMessage(err),
      }));
    } finally {
      setUpdatingPlanId(null);
    }
  };

  const visibleSubscriptions =
    activeSection === "overview"
      ? filteredSubscriptions.slice(0, 5)
      : filteredSubscriptions;

  const headerTitle =
    activeSection === "overview"
      ? "Dashboard Overview"
      : activeSection === "plans"
        ? "Plans & Pricing"
        : "Subscription Management";

  const headerDescription =
    activeSection === "plans"
      ? "Manage subscription plans and update their pricing."
      : `Welcome back, ${username || "Super Admin"}. Here's your platform summary.`;

  return (
    <div className="sa-shell">
      <aside className="sa-sidebar">
        <div className="sa-brand">
          <div className="sa-brand-icon">SM</div>

          <div>
            <strong>Smart Matrimonial</strong>
            <span>SAAS PLATFORM</span>
          </div>
        </div>

        <div className="sa-sidebar-label">MAIN MENU</div>

        <nav className="sa-navigation">
          <button
            className={
              activeSection === "overview" ? "active" : ""
            }
            onClick={() => setActiveSection("overview")}
          >
            <span>▦</span>
            Overview
          </button>

          <button
            className={
              activeSection === "subscriptions" ? "active" : ""
            }
            onClick={() => setActiveSection("subscriptions")}
          >
            <span>▤</span>
            Subscriptions
          </button>

          <button
            className={
              activeSection === "plans" ? "active" : ""
            }
            onClick={() => setActiveSection("plans")}
          >
            <span>₹</span>
            Plans & Pricing
          </button>
        </nav>

        <div className="sa-sidebar-bottom">
          <div className="sa-user-card">
            <div className="sa-avatar">
              {(username || "S").charAt(0).toUpperCase()}
            </div>

            <div className="sa-user-details">
              <strong>{username || "Super Admin"}</strong>
              <span>Super Administrator</span>
            </div>
          </div>

          <button className="sa-logout" onClick={onLogout}>
            ↪ Sign Out
          </button>
        </div>
      </aside>

      <main className="sa-main">
        <header className="sa-header">
          <div>
            <span className="sa-eyebrow">
              PLATFORM ADMINISTRATION
            </span>

            <h1>{headerTitle}</h1>

            <p>{headerDescription}</p>
          </div>

          <button
            className="sa-refresh"
            onClick={() => loadDashboard(false)}
            disabled={refreshing || loading}
          >
            {refreshing ? "Refreshing..." : "↻ Refresh"}
          </button>
        </header>

        {error && (
          <div className="sa-alert sa-alert-error">
            <span>{error}</span>

            <button onClick={() => loadDashboard(true)}>
              Retry
            </button>
          </div>
        )}

        {actionError && (
          <div className="sa-alert sa-alert-error">
            {actionError}
          </div>
        )}

        {actionMessage && (
          <div className="sa-alert sa-alert-success">
            {actionMessage}
          </div>
        )}

        {loading ? (
          <div className="sa-loading">
            <div className="sa-spinner" />
            <p>Loading Super Admin Dashboard...</p>
          </div>
        ) : !error ? (
          <>
            {activeSection === "overview" && (
              <>
                <section className="sa-welcome-card">
                  <div>
                    <span>SUPER ADMIN CONTROL CENTER</span>

                    <h2>Manage your matrimonial platform</h2>

                    <p>
                      {dashboardInfo?.message ||
                        "Super Admin access verified."}
                    </p>
                  </div>

                  <div className="sa-welcome-symbol">♥</div>
                </section>

                <section className="sa-stats-grid">
                  <StatCard
                    icon="▤"
                    label="Total Subscriptions"
                    value={stats.total}
                    description="All subscription records"
                  />

                  <StatCard
                    icon="✓"
                    label="Active Subscriptions"
                    value={stats.active}
                    description="Currently active"
                  />

                  <StatCard
                    icon="◷"
                    label="Pending Subscriptions"
                    value={stats.pending}
                    description="Awaiting activation"
                  />

                  <StatCard
                    icon="⌁"
                    label="Expired / Cancelled"
                    value={stats.ended}
                    description="Inactive subscriptions"
                  />
                </section>
              </>
            )}

            {/* SUBSCRIPTION MANAGEMENT */}
            {activeSection !== "plans" && (
              <section className="sa-content-card">
                <div className="sa-section-heading">
                  <div>
                    <span className="sa-eyebrow">
                      PLATFORM MANAGEMENT
                    </span>

                    <h2>
                      {activeSection === "overview"
                        ? "Recent Subscriptions"
                        : "All Subscriptions"}
                    </h2>

                    <p>
                      Review subscriptions and manage their details.
                    </p>
                  </div>

                  {activeSection === "overview" && (
                    <button
                      className="sa-view-all"
                      onClick={() =>
                        setActiveSection("subscriptions")
                      }
                    >
                      View All →
                    </button>
                  )}
                </div>

                {activeSection === "subscriptions" && (
                  <div className="sa-filters">
                    <input
                      type="search"
                      placeholder="Search user, tenant or plan..."
                      value={search}
                      onChange={(event) =>
                        setSearch(event.target.value)
                      }
                    />

                    <select
                      value={statusFilter}
                      onChange={(event) =>
                        setStatusFilter(event.target.value)
                      }
                    >
                      <option value="all">All Statuses</option>

                      {STATUS_OPTIONS.map((option) => (
                        <option
                          key={option.value}
                          value={option.value}
                        >
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="sa-table-wrapper">
                  <table className="sa-table">
                    <thead>
                      <tr>
                        <th>USER</th>
                        <th>TENANT</th>
                        <th>PLAN</th>
                        <th>PRICE</th>
                        <th>PROFILES</th>
                        <th>PERIOD</th>
                        <th>STATUS</th>
                        <th>ACTION</th>
                      </tr>
                    </thead>

                    <tbody>
                      {visibleSubscriptions.map((item) => {
                        const id = String(item.id);

                        const selectedStatus =
                          draftStatuses[id] ||
                          item.status ||
                          "pending";

                        return (
                          <tr key={id}>
                            <td>
                              <strong>
                                {item.user || "Unknown"}
                              </strong>

                              <small>
                                Subscription #{item.id}
                              </small>
                            </td>

                            <td>{item.tenant || "—"}</td>
                            <td>{item.plan || "—"}</td>
                            <td>{formatPrice(item.price)}</td>
                            <td>{item.max_profiles ?? "—"}</td>

                            <td>
                              <span className="sa-date">
                                {formatDate(item.start_date)}
                              </span>

                              <small>
                                to {formatDate(item.end_date)}
                              </small>
                            </td>

                            <td>
                              <StatusBadge status={item.status} />
                            </td>

                            <td>
                              <div className="sa-action-cell">
                                <select
                                  value={selectedStatus}
                                  onChange={(event) =>
                                    setDraftStatuses((previous) => ({
                                      ...previous,
                                      [id]: event.target.value,
                                    }))
                                  }
                                  disabled={updatingId === id}
                                  aria-label={`Status for subscription ${id}`}
                                >
                                  {STATUS_OPTIONS.map((option) => (
                                    <option
                                      key={option.value}
                                      value={option.value}
                                    >
                                      {option.label}
                                    </option>
                                  ))}
                                </select>

                                <button
                                  className="sa-save-button"
                                  onClick={() =>
                                    handleStatusUpdate(item)
                                  }
                                  disabled={
                                    updatingId === id ||
                                    selectedStatus === item.status
                                  }
                                >
                                  {updatingId === id
                                    ? "Saving..."
                                    : "Save"}
                                </button>

                                <button
                                  type="button"
                                  className="sa-edit-button"
                                  onClick={() =>
                                    handleOpenEdit(item)
                                  }
                                  disabled={
                                    updatingId === id || savingEdit
                                  }
                                >
                                  Edit
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}

                      {visibleSubscriptions.length === 0 && (
                        <tr>
                          <td colSpan="8" className="sa-empty">
                            No subscriptions found.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="sa-table-footer">
                  Showing {visibleSubscriptions.length} of{" "}
                  {filteredSubscriptions.length} subscriptions
                </div>
              </section>
            )}

            {/* PLANS AND PRICING MANAGEMENT */}
            {activeSection === "plans" && (
              <section className="sa-content-card">
                <div className="sa-section-heading">
                  <div>
                    <span className="sa-eyebrow">
                      PLAN CONFIGURATION
                    </span>

                    <h2>Subscription Plans & Pricing</h2>

                    <p>
                      Manage your platform subscription plan prices.
                    </p>
                  </div>
                </div>

                <div className="sa-plan-note">
                  <strong>Important:</strong> This is a plan-level
                  price change. It updates the price associated with
                  that plan. Existing Payment records and their
                  recorded payment amounts remain unchanged.
                </div>

                <div className="sa-table-wrapper">
                  <table className="sa-table sa-plans-table">
                    <thead>
                      <tr>
                        <th>PLAN</th>
                        <th>CURRENT PRICE</th>
                        <th>DURATION</th>
                        <th>MAX PROFILES</th>
                        <th>STATUS</th>
                        <th>NEW PRICE (INR)</th>
                        <th>ACTION</th>
                      </tr>
                    </thead>

                    <tbody>
                      {subscriptionPlans.map((plan) => {
                        const id = String(plan.id);

                        const priceValue =
                          planPriceDrafts[id] ??
                          String(plan.price ?? "");

                        const isUpdating = updatingPlanId === id;

                        return (
                          <tr key={id}>
                            <td>
                              <strong>{plan.name || "Unnamed Plan"}</strong>

                              <small>Plan #{plan.id}</small>
                            </td>

                            <td>
                              <strong>
                                {formatPrice(plan.price)}
                              </strong>
                            </td>

                            <td>
                              {plan.duration_days ?? "—"} days
                            </td>

                            <td>
                              {plan.max_profiles ?? "—"}
                            </td>

                            <td>
                              <span
                                className={`sa-plan-state ${
                                  plan.is_active
                                    ? "is-active"
                                    : "is-inactive"
                                }`}
                              >
                                {plan.is_active ? "Active" : "Inactive"}
                              </span>
                            </td>

                            <td className="sa-plan-price-cell">
                              <div className="sa-plan-price-editor">
                                <span className="sa-plan-currency">
                                  ₹
                                </span>

                                <input
                                  className="sa-price-input"
                                  type="number"
                                  min="0"
                                  max="99999999.99"
                                  step="0.01"
                                  value={priceValue}
                                  onChange={(event) =>
                                    handlePlanPriceChange(
                                      plan.id,
                                      event.target.value,
                                    )
                                  }
                                  disabled={isUpdating}
                                  aria-label={`New price for ${plan.name}`}
                                />
                              </div>

                              {planPriceErrors[id] && (
                                <small className="sa-plan-error">
                                  {planPriceErrors[id]}
                                </small>
                              )}
                            </td>

                            <td>
                              <button
                                type="button"
                                className="sa-plan-save-button"
                                onClick={() =>
                                  handleSavePlanPrice(plan)
                                }
                                disabled={
                                  isUpdating ||
                                  priceValue === "" ||
                                  subscriptionPlans.length === 0
                                }
                              >
                                {isUpdating
                                  ? "Updating..."
                                  : "Update Price"}
                              </button>
                            </td>
                          </tr>
                        );
                      })}

                      {subscriptionPlans.length === 0 && (
                        <tr>
                          <td colSpan="7" className="sa-empty">
                            No subscription plans found.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="sa-table-footer">
                  Total Plans: {subscriptionPlans.length}
                </div>
              </section>
            )}
          </>
        ) : null}

        {/* EDIT SUBSCRIPTION MODAL */}
        {editingSubscription && (
          <div
            className="sa-modal-backdrop"
            onClick={handleCloseEdit}
          >
            <div
              className="sa-edit-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="sa-edit-title"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="sa-edit-modal-header">
                <div>
                  <span className="sa-eyebrow">
                    SUBSCRIPTION MANAGEMENT
                  </span>

                  <h2 id="sa-edit-title">
                    Edit Subscription
                  </h2>

                  <p>
                    Subscription #{editingSubscription.id}
                  </p>
                </div>

                <button
                  type="button"
                  className="sa-modal-close"
                  onClick={handleCloseEdit}
                  disabled={savingEdit}
                  aria-label="Close edit form"
                >
                  ×
                </button>
              </div>

              {editError && (
                <div className="sa-alert sa-alert-error">
                  {editError}
                </div>
              )}

              <form onSubmit={handleSaveEdit}>
                <div className="sa-edit-grid">
                  <label className="sa-edit-field">
                    <span>Subscription Plan</span>

                    <select
                      name="plan_id"
                      value={editForm.plan_id}
                      onChange={handleEditChange}
                      required
                    >
                      <option value="">
                        Select Plan
                      </option>

                      {subscriptionPlans.map((plan) => (
                        <option
                          key={plan.id}
                          value={String(plan.id)}
                        >
                          {plan.name} — {formatPrice(plan.price)}
                          {" · "}
                          {plan.duration_days} days
                          {!plan.is_active ? " (Inactive)" : ""}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="sa-edit-field">
                    <span>Subscription Status</span>

                    <select
                      name="status"
                      value={editForm.status}
                      onChange={handleEditChange}
                      required
                    >
                      {STATUS_OPTIONS.map((option) => (
                        <option
                          key={option.value}
                          value={option.value}
                        >
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="sa-edit-field">
                    <span>Start Date</span>

                    <input
                      type="date"
                      name="start_date"
                      value={editForm.start_date}
                      onChange={handleEditChange}
                      required
                    />
                  </label>

                  <label className="sa-edit-field">
                    <span>End Date</span>

                    <input
                      type="date"
                      name="end_date"
                      value={editForm.end_date}
                      onChange={handleEditChange}
                      min={editForm.start_date || undefined}
                      required
                    />
                  </label>
                </div>

                <div className="sa-edit-actions">
                  <button
                    type="button"
                    className="sa-cancel-button"
                    onClick={handleCloseEdit}
                    disabled={savingEdit}
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    className="sa-save-edit-button"
                    disabled={
                      savingEdit || subscriptionPlans.length === 0
                    }
                  >
                    {savingEdit ? "Updating..." : "Save Changes"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        <footer className="sa-footer">
          Smart Matrimonial SaaS Platform · Super Admin Panel
        </footer>
      </main>
    </div>
  );
}

export default SuperAdminDashboard;
