import BigStat from '../components/blocks/BigStat.astro';
import PointCards from '../components/blocks/PointCards.astro';
import PointCard from '../components/blocks/PointCard.astro';
import ChartTakeaway from '../components/blocks/ChartTakeaway.astro';
import Timeline from '../components/blocks/Timeline.astro';
import TimelineItem from '../components/blocks/TimelineItem.astro';
import CompareTable from '../components/blocks/CompareTable.astro';
import BullBaseBear from '../components/blocks/BullBaseBear.astro';
import Scenario from '../components/blocks/Scenario.astro';
import PullQuote from '../components/blocks/PullQuote.astro';
import Figure from '../components/blocks/Figure.astro';

// Available inside company chapter/summary MDX files, e.g. <BigStat value="42%" label="Return" />
export const mdxComponents = {
  BigStat,
  PointCards,
  PointCard,
  ChartTakeaway,
  Timeline,
  TimelineItem,
  CompareTable,
  BullBaseBear,
  Scenario,
  PullQuote,
  Figure,
};
