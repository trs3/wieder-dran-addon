from datetime import date as Date
from typing import Literal
from pydantic import BaseModel, Field, field_validator
from .recurrence import Rule


class TaskInput(BaseModel):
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
