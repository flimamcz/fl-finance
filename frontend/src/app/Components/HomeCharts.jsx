import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  FiBarChart2,
  FiPieChart,
  FiTrendingDown,
  FiTrendingUp,
} from "react-icons/fi";

function HomeCharts({
  chartData,
  categoryData,
  chartView,
  setChartView,
  timeRange,
  setTimeRange,
  showValues,
  formatCurrency,
  initialized,
}) {
  const subtitle = timeRange === "week"
    ? "Esta semana"
    : timeRange === "month"
      ? "Este mês"
      : timeRange === "year"
        ? "Este ano"
        : "Últimos 30 dias";

  const formatAxisValue = (value) => showValues
    ? `R$ ${value.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`
    : "••••";

  const tooltipContentStyle = {
    backgroundColor: "var(--bg-card)",
    border: "1px solid var(--border)",
    borderRadius: "8px",
    color: "var(--text-primary)",
  };

  return (
    <>
      <div className="chart-card">
        <div className="chart-header">
          <div>
            <h3>Fluxo Financeiro</h3>
            <span className="chart-subtitle">{subtitle}</span>
          </div>
          <div className="chart-controls">
            <div className="view-toggle">
              <button
                className={`view-btn ${chartView === "bar" ? "active" : ""}`}
                onClick={() => setChartView("bar")}
                title="Gráfico de barras"
              >
                <FiBarChart2 />
              </button>
              <button
                className={`view-btn ${chartView === "area" ? "active" : ""}`}
                onClick={() => setChartView("area")}
                title="Gráfico de área"
              >
                <FiTrendingUp />
              </button>
              <button
                className={`view-btn ${chartView === "line" ? "active" : ""}`}
                onClick={() => setChartView("line")}
                title="Gráfico de linha"
              >
                <FiTrendingDown />
              </button>
            </div>
            <select
              value={timeRange}
              onChange={(event) => setTimeRange(event.target.value)}
              className="chart-filter"
            >
              <option value="week">Esta semana</option>
              <option value="month">Este mês</option>
              <option value="year">Este ano</option>
              <option value="all">Últimos 30 dias</option>
            </select>
          </div>
        </div>

        <div className="chart-container">
          {chartData.length > 0 ? (
            <ResponsiveContainer width="100%" height={250}>
              {chartView === "bar" ? (
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" stroke="#64748b" />
                  <YAxis stroke="#64748b" tickFormatter={formatAxisValue} />
                  <RechartsTooltip
                    formatter={(value) => showValues
                      ? [formatCurrency(value), "Valor"]
                      : ["••••", "Valor"]}
                    labelFormatter={(label) => `Período: ${label}`}
                    contentStyle={tooltipContentStyle}
                  />
                  <Bar dataKey="total" fill="#6366f1" radius={[4, 4, 0, 0]} name="Total" />
                </BarChart>
              ) : chartView === "area" ? (
                <AreaChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" stroke="#64748b" />
                  <YAxis stroke="#64748b" tickFormatter={formatAxisValue} />
                  <RechartsTooltip
                    formatter={(value) => showValues
                      ? [formatCurrency(value), "Valor"]
                      : ["••••", "Valor"]}
                    contentStyle={tooltipContentStyle}
                  />
                  <Area
                    type="monotone"
                    dataKey="total"
                    fill="#6366f1"
                    stroke="#6366f1"
                    fillOpacity={0.3}
                    name="Total"
                  />
                </AreaChart>
              ) : (
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" stroke="#64748b" />
                  <YAxis stroke="#64748b" tickFormatter={formatAxisValue} />
                  <RechartsTooltip
                    formatter={(value) => showValues
                      ? [formatCurrency(value), "Valor"]
                      : ["••••", "Valor"]}
                    contentStyle={tooltipContentStyle}
                  />
                  <Line
                    type="monotone"
                    dataKey="total"
                    stroke="#6366f1"
                    strokeWidth={2}
                    dot={{ r: 4 }}
                    activeDot={{ r: 6 }}
                    name="Total"
                  />
                </LineChart>
              )}
            </ResponsiveContainer>
          ) : (
            <div className="no-chart-data">
              <FiBarChart2 size={48} />
              <p>{initialized
                ? "Nenhum dado disponível para o período selecionado"
                : "Carregando dados financeiros..."}</p>
            </div>
          )}
        </div>
      </div>

      <div className="chart-card">
        <div className="chart-header">
          <div>
            <h3>Distribuição por Categoria</h3>
            <span className="chart-subtitle">Proporção dos gastos</span>
          </div>
        </div>
        <div className="chart-container">
          {categoryData.length > 0 && categoryData[0].name !== "Sem dados" ? (
            <>
              <ResponsiveContainer width="100%" height={200}>
                <PieChart>
                  <Pie
                    data={categoryData}
                    cx="50%"
                    cy="50%"
                    labelLine={false}
                    label={(entry) => showValues
                      ? `${entry.name}: ${formatCurrency(entry.value)}`
                      : `${entry.name}: ••••••`}
                    outerRadius={70}
                    innerRadius={30}
                    paddingAngle={3}
                    dataKey="value"
                    nameKey="name"
                  >
                    {categoryData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <RechartsTooltip
                    formatter={(value) => showValues ? formatCurrency(value) : "••••••"}
                    labelFormatter={(name) => `Categoria: ${name}`}
                    contentStyle={tooltipContentStyle}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pie-legend">
                {categoryData.map((item, index) => (
                  <div key={index} className="legend-item">
                    <span
                      className="legend-color"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="legend-label">{item.name}</span>
                    <span className="legend-value">
                      {showValues ? formatCurrency(item.value) : "••••••"}
                    </span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="no-chart-data">
              <FiPieChart size={48} />
              <p>Adicione transações para ver a distribuição</p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

export default HomeCharts;
