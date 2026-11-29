from datetime import date as Date
from typing import Literal
from pydantic import BaseModel, Field, field_validator, model_validator
from .recurrence import Rule, add_interval


class Contract(BaseModel):
    supplier: str = Field(default='', max_length=200)
    # end_date remains compatible with older saved contracts; it now denotes
    # the end of the minimum term, not an automatic end of the contract.
    end_date: Date | None = None
    start_date: Date | None = None
    minimum_term: int | None = Field(default=None, ge=1, le=1200)
    minimum_term_unit: Literal['month', 'year'] = 'month'
    notice_period: int = Field(default=1, ge=0, le=3650)
    notice_unit: Literal['day', 'month'] = 'month'
    reminder_days: int = Field(default=28, ge=0, le=365)

    def dates(self):
        deadline = add_interval(self.end_date, -self.notice_period, self.notice_unit)
        return deadline, add_interval(deadline, -self.reminder_days, 'day')

    @model_validator(mode='after')
    def valid_range(self):
        try:
            if self.start_date:
                if self.minimum_term is None:
                    raise ValueError('Mindestlaufzeit fehlt.')
                anniversary = add_interval(self.start_date, self.minimum_term, self.minimum_term_unit)
                # Include the start day; when that day is missing in the target
                # month, keep its last day rather than subtracting another day.
                self.end_date = (anniversary if anniversary.day < self.start_date.day
                                 else add_interval(anniversary, -1, 'day'))
            if self.end_date is None:
                raise ValueError('Vertragsbeginn und Mindestlaufzeit fehlen.')
            deadline, reminder = self.dates()
            if min(self.end_date.year, deadline.year, reminder.year, self.start_date.year if self.start_date else 1900) < 1900:
                raise ValueError('Vertragsdaten müssen nach 1900 liegen.')
        except (ValueError, OverflowError):
            raise ValueError('Vertragsbeginn, Mindestlaufzeit, Frist oder Erinnerung sind unvollständig oder liegen außerhalb des unterstützten Datumsbereichs.')
        return self


class TaskInput(BaseModel):
    contract: Contract | None = None
    title: str = Field(min_length=1, max_length=200)
    notes: str = Field(default='', max_length=10000)
    category_id: int | None = None
    member_id: int | None = None
    priority: Literal['low', 'normal', 'high'] = 'normal'
    lead_days: int = Field(default=7, ge=0, le=365)
    rule: Rule
    due_date: Date | None = None
    last_completed: Date | None = None
    version: int | None = Field(default=None, ge=1)

    @field_validator('title')
    @classmethod
    def nonblank(cls, value):
        value = value.strip()
        if not value:
            raise ValueError('Bitte einen Aufgabennamen eingeben.')
        return value

    @field_validator('last_completed')
    @classmethod
    def valid_date(cls, value):
        if value and value.year < 1900:
            raise ValueError('Das Datum muss nach 1900 liegen.')
        return value


class Action(BaseModel):
    version: int = Field(ge=1)
    action: Literal['complete', 'skip', 'snooze', 'pause', 'resume', 'archive', 'unarchive']
    date: Date | None = None
    member_id: int | None = None


class Revision(BaseModel):
    version: int = Field(ge=1)
    undo: bool = False
    date: Date | None = None
    reason: str = Field(default='', max_length=500)


class Login(BaseModel):
    password: str = Field(max_length=1024)


class CategoryInput(BaseModel):
    name: str = Field(min_length=1, max_length=80)


class PasswordChange(BaseModel):
    current_password: str = Field(max_length=1024)
    new_password: str = Field(min_length=12, max_length=1024)


class SettingsInput(BaseModel):
    member_names: list[str] = Field(min_length=2, max_length=2)
    theme: Literal['system', 'light', 'dark'] = 'system'

    @field_validator('member_names')
    @classmethod
    def names(cls, names):
        if any(not n.strip() or len(n.strip()) > 60 for n in names):
            raise ValueError('Beide Namen müssen 1 bis 60 Zeichen lang sein.')
        return [n.strip() for n in names]
