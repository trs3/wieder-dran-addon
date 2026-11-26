"""Reine Kalenderarithmetik; keine Datenbank und keine Uhrzeit in Terminregeln."""
from calendar import monthrange
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo
from pydantic import BaseModel, Field, model_validator
from typing import Literal


class Rule(BaseModel):
    kind: Literal['completion', 'fixed', 'once'] = 'completion'
    interval: int = Field(default=1, ge=1, le=1000)
    unit: Literal['day', 'week', 'month', 'year'] = 'week'
    anchor: date
    relative: bool = False

    @model_validator(mode='after')
    def supported_range(self):
        try:
            self.initial()
            add_interval(self.anchor, self.interval, self.unit)
        except (ValueError, OverflowError):
            raise ValueError('Das Intervall liegt außerhalb des unterstützten Kalenderbereichs.')
        return self

    def initial(self) -> date:
        return add_interval(self.anchor, self.interval, self.unit) if self.kind == 'once' and self.relative else self.anchor


def today(timezone: str = 'Europe/Berlin', now: datetime | None = None) -> date:
    return (now or datetime.now(ZoneInfo(timezone))).astimezone(ZoneInfo(timezone)).date()


def add_interval(start: date, amount: int, unit: str) -> date:
    if unit in ('day', 'week'):
        return start + timedelta(days=amount * (7 if unit == 'week' else 1))
    months = amount * (12 if unit == 'year' else 1)
    index = start.year * 12 + start.month - 1 + months
    year, month0 = divmod(index, 12)
    return date(year, month0 + 1, min(start.day, monthrange(year, month0 + 1)[1]))


def fixed_after(rule: Rule, threshold: date) -> date:
    """Immer vom Originalanker rechnen, niemals vom gekürzten Februar-Termin."""
    if threshold < rule.anchor:
        return rule.anchor
    if rule.unit in ('day', 'week'):
        step = rule.interval * (7 if rule.unit == 'week' else 1)
        n = (threshold - rule.anchor).days // step + 1
    else:
        step = rule.interval * (12 if rule.unit == 'year' else 1)
        months = (threshold.year - rule.anchor.year) * 12 + threshold.month - rule.anchor.month
        n = max(0, months // step)
    candidate = add_interval(rule.anchor, n * rule.interval, rule.unit)
    while candidate <= threshold:
        n += 1
        candidate = add_interval(rule.anchor, n * rule.interval, rule.unit)
    return candidate


def next_due(rule: Rule, scheduled: date, actual: date, skip: bool = False) -> date | None:
    if rule.kind == 'once':
        return None
    if rule.kind == 'fixed':
        return fixed_after(rule, max(scheduled, actual))
    if skip:
        temporary = rule.model_copy(update={'anchor': scheduled, 'kind': 'fixed'})
        return fixed_after(temporary, max(scheduled, actual))
    return add_interval(actual, rule.interval, rule.unit)


def forecast(rule: Rule, scheduled: date, effective: date, end: date, limit: int = 400, reference: date | None = None):
    """Erster Termin ist real; alle folgenden Termine sind nur Prognosen."""
    yield effective, False
    cursor = scheduled
    actual = max(effective, reference) if reference else effective
    for _ in range(limit):
        following = next_due(rule, cursor, actual)
        if following is None or following > end:
            break
        yield following, True
        cursor = actual = following
