import {
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
} from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";

export interface RadarScorePoint {
  category: string;
  score: number;
  fullMark: number;
}

const chartConfig = {
  score: {
    label: "Score",
    color: "var(--primary)",
  },
} satisfies ChartConfig;

/**
 * Splits a category label into balanced multi-line chunks so long names
 * (e.g. "Software Design & Architecture") wrap cleanly instead of clipping
 * at the edges of the radar SVG. Normal words (<= 15 chars) stay intact,
 * while unusually long single-word tokens are chunked so they cannot overflow.
 */
function wrapRadarLabel(label: string, maxCharsPerLine: number): string[] {
  const words = label.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [""];

  const limit = Math.max(8, maxCharsPerLine);
  const singleWordSplitThreshold = Math.max(limit, 15);
  const lines: string[] = [];
  let currentLine = "";

  for (const word of words) {
    if (word.length > singleWordSplitThreshold) {
      if (currentLine) {
        lines.push(currentLine);
        currentLine = "";
      }
      for (let i = 0; i < word.length; i += limit) {
        const chunk = word.slice(i, i + limit);
        if (i + limit < word.length) {
          lines.push(chunk);
        } else {
          currentLine = chunk;
        }
      }
      continue;
    }

    if (!currentLine) {
      currentLine = word;
      continue;
    }

    const candidate = `${currentLine} ${word}`;
    if (candidate.length <= limit) {
      currentLine = candidate;
    } else {
      lines.push(currentLine);
      currentLine = word;
    }
  }

  if (currentLine) {
    lines.push(currentLine);
  }

  return lines;
}

interface RadarAngleTickProps {
  x?: number | string;
  y?: number | string;
  cx?: number | string;
  cy?: number | string;
  textAnchor?: "start" | "middle" | "end" | "inherit";
  verticalAnchor?: "start" | "middle" | "end";
  payload?: { value?: string };
}

export function RadarAngleTick({
  x = 0,
  y = 0,
  cx = 200,
  cy = 150,
  textAnchor = "middle",
  verticalAnchor = "middle",
  payload,
}: RadarAngleTickProps) {
  const label = String(payload?.value ?? "");
  const numX = Number(x);
  const numY = Number(y);
  const numCx = Number(cx) || 200;
  const numCy = Number(cy) || 150;

  const isCompact = numCx < 175;
  const fontSize = isCompact ? 10 : 11;
  const lineHeight = isCompact ? 12 : 14;
  const approxCharWidth = fontSize * 0.58;

  // Estimate horizontal room between this vertex tick and the nearest SVG edge.
  let availableWidth: number;
  if (textAnchor === "end") {
    availableWidth = Math.max(68, numX - 6);
  } else if (textAnchor === "start") {
    availableWidth = Math.max(68, 2 * numCx - numX - 6);
  } else {
    availableWidth = Math.max(120, Math.min(220, numCx * 1.35));
  }

  const maxCharsPerLine = Math.max(12, Math.floor(availableWidth / approxCharWidth));
  const lines = wrapRadarLabel(label, maxCharsPerLine);

  // Anchor the multi-line block away from the radar polygon so lines never overlap the chart.
  const isTop = verticalAnchor === "end" || (verticalAnchor !== "start" && numY < numCy - 20 && textAnchor === "middle");
  const isBottom = verticalAnchor === "start" || (numY > numCy + 20 && textAnchor === "middle");

  let firstLineDy: number;
  let dominantBaseline: "auto" | "hanging" | "central";

  if (isTop) {
    dominantBaseline = "auto";
    firstLineDy = -((lines.length - 1) * lineHeight);
  } else if (isBottom) {
    dominantBaseline = "hanging";
    firstLineDy = 2;
  } else {
    dominantBaseline = "central";
    firstLineDy = -((lines.length - 1) * lineHeight) / 2;
  }

  return (
    <text
      x={numX}
      y={numY}
      textAnchor={textAnchor}
      dominantBaseline={dominantBaseline}
      fill="var(--foreground)"
      fontSize={fontSize}
      fontWeight={500}
      className="recharts-polar-angle-axis-tick-value"
    >
      <title>{label}</title>
      {lines.map((line, index) => (
        <tspan
          key={`${label}-${index}`}
          x={numX}
          dy={index === 0 ? firstLineDy : lineHeight}
        >
          {line}
        </tspan>
      ))}
    </text>
  );
}

interface RubricRadarChartProps {
  data: RadarScorePoint[];
}

export function RubricRadarChart({ data }: RubricRadarChartProps) {
  // A 3-point triangle extends twice as far above center as below it, so nudging cy down balances space.
  const cy = data.length === 3 ? "56%" : "50%";

  return (
    <div
      role="img"
      aria-label="Radar chart showing rubric scores on a 1 to 5 scale"
      className="mx-auto w-full"
    >
      <ChartContainer
        config={chartConfig}
        className="aspect-auto h-[290px] w-full sm:h-[340px]"
      >
        <RadarChart
          data={data}
          cx="50%"
          cy={cy}
          outerRadius="56%"
          margin={{ top: 28, right: 20, bottom: 20, left: 20 }}
        >
          <PolarGrid stroke="var(--border)" className="stroke-border" />
          <PolarAngleAxis
            dataKey="category"
            tick={(tickProps) => <RadarAngleTick {...tickProps} />}
          />
          <PolarRadiusAxis
            angle={30}
            domain={[0, 5]}
            ticks={[1, 2, 3, 4, 5]}
            stroke="var(--border)"
            tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
          />
          <ChartTooltip
            cursor={false}
            content={<ChartTooltipContent hideLabel indicator="line" />}
          />
          <Radar
            {...({
              name: "Score",
              dataKey: "score",
              stroke: "var(--primary)",
              fill: "var(--primary)",
              fillOpacity: 0.35,
            } as any)}
          />
        </RadarChart>
      </ChartContainer>
    </div>
  );
}
