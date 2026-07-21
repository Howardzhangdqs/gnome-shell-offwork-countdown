import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import GLib from 'gi://GLib';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

/**
 * 每日排班表。
 * 键 = GLib.DateTime.get_day_of_week() 的返回值（ISO 8601：1=周一 … 7=周日）。
 * 值：
 *   null      -> 当天休息
 *   [时, 分]  -> 当天下班时间（24 小时制）
 *
 * 当前设置：周日、周一双休；其余工作日均为 9:30 上班、18:30 下班。
 */
const SCHEDULE = {
    1: null,        // 周一 - 休
    2: [18, 30],    // 周二
    3: [18, 30],    // 周三
    4: [18, 30],    // 周四
    5: [18, 30],    // 周五
    6: [18, 30],    // 周六
    7: null,        // 周日 - 休
};

/**
 * 特殊排班覆盖表（按 ISO 日期 YYYY-MM-DD）。
 * 优先级高于 SCHEDULE，用于临时调整某一天。值同 SCHEDULE：
 *   null      -> 当天休息
 *   [时, 分]  -> 当天下班时间（上班时间 = 下班时间 - WORK_HOURS）
 */
const SPECIAL_DATES = {
    '2026-07-01': [18, 30],  // 今日特判：9:30 上班，18:30 下班
};

const REST_TEXT = '休息中 🌴';
const OFF_TEXT = '已下班 🎉';
/** 下班后附加的提醒文案。 */
const AFTER_WORK_TIP = '记得倒垃圾 🗑️';

/** 日薪（元），用于计算今日已挣金额。 */
const DAILY_SALARY = 400;
/** 每日工作时长（小时），上班时间 = 下班时间 - WORK_HOURS。 */
const WORK_HOURS = 9;

const WorkCountdownIndicator = GObject.registerClass(
class WorkCountdownIndicator extends PanelMenu.Button {
    _init() {
        super._init(0.0, 'Work Countdown');

        this._label = new St.Label({
            text: '下班 --:--:-- · 已挣 ¥---.--',
            style_class: 'work-countdown-label',
            y_align: Clutter.ActorAlign.CENTER,
        });

        // PanelMenu.Button 的 vfunc_allocate 会把唯一子元素强制填满整个按钮高度
        // （y1=0, y2=availHeight，且不读 child 的 y_align）；St.Label 被拉满后
        // 文本默认贴顶。这里套一层 St.Bin：Bin 被填满全高，其内部 BinLayout
        // 再按 label.y_align=CENTER 把 label 垂直居中，文字便随之居中。
        this._labelBin = new St.Bin({x_expand: true});
        this._labelBin.set_child(this._label);
        this.add_child(this._labelBin);

        // 两个独立节拍：秒针对齐整秒（匀速走），分钱对齐整分钱边界（一分一涨）。
        // 拆成两个计时器后节奏互不干扰——此前单计时器按 ≈0.81s 的分钱节拍刷新，
        // 秒针只能在 810ms / 1620ms 之间跳，肉眼可见「秒不均」。
        this._secondsTimeoutId = null;
        this._centsTimeoutId = null;
        this._scheduleSeconds();
        this._scheduleCents();
    }

    /** 解析今日排班：SPECIAL_DATES 优先，回退 SCHEDULE；null 表示当天休息。 */
    _resolveToday(now) {
        const dateKey = now.format('%Y-%m-%d');
        return (dateKey in SPECIAL_DATES)
            ? SPECIAL_DATES[dateKey]
            : SCHEDULE[now.get_day_of_week()];
    }

    /** 到下一个自然日 00:00 的延迟（ms）。用于显示静止的状态（休息 / 已下班）。 */
    _delayUntilTomorrowMs(now) {
        const tomorrow = GLib.DateTime.new_local(
            now.get_year(), now.get_month(), now.get_day_of_month(),
            0, 0, 0
        ).add_days(1);
        return Math.max(1, Math.floor(tomorrow.difference(now) / 1000));
    }

    /**
     * 秒针节拍：对齐到「下一个整秒边界」。
     *
     * 显示秒 = floor(diff/1e6)，diff = offWork - now 单调递减，在 diff 跌破
     * 1e6 的整数倍时翻转。故对齐到该翻转点即可让秒针匀速走。
     */
    _scheduleSeconds() {
        this._update();
        const delayMs = this._nextSecondsDelayMs();
        this._secondsTimeoutId = GLib.timeout_add(
            GLib.PRIORITY_LOW,
            delayMs,
            () => {
                this._scheduleSeconds();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _nextSecondsDelayMs() {
        const now = GLib.DateTime.new_now_local();
        const today = this._resolveToday(now);

        // 休息日 / 已下班：显示静止，刷到次日 0 点即可
        if (!today)
            return this._delayUntilTomorrowMs(now);

        const [hour, minute] = today;
        const offWork = GLib.DateTime.new_local(
            now.get_year(), now.get_month(), now.get_day_of_month(),
            hour, minute, 0
        );
        if (now.difference(offWork) >= 0)
            return this._delayUntilTomorrowMs(now);

        // 上班前 + 工作中都对齐整秒，秒针就不会在上班前「冻结」数小时。
        // 注意：显示秒是「跌破整数倍才翻」，故需严格越过边界——用
        // floor(delayUs/1000)+1 保证落在边界之后，避免踩在边界上读到旧值。
        const diffUs = offWork.difference(now);
        const remainder = diffUs % 1000000;
        const delayUs = remainder === 0 ? 1000000 : remainder;
        return Math.max(1, Math.floor(delayUs / 1000) + 1);
    }

    /**
     * 分钱节拍：对齐到「下一个整分钱边界」，仅工作中激活。
     *
     * 必须与 _update 用同一套连续公式反推翻转点：
     *   earnedCents = floor(elapsedUs * centsPerDay / workDurationUs)
     *   翻转点      = (currentCents+1) * workDurationUs / centsPerDay
     * 早先的离散累乘公式 floor(workDurationUs/centsPerDay) 只在整除日薪（如 ¥400）
     * 下与显示一致；非整除日薪（如 ¥350）会「调度到了但金额没跳」。
     */
    _scheduleCents() {
        this._update();
        const delayMs = this._nextCentsDelayMs();
        this._centsTimeoutId = GLib.timeout_add(
            GLib.PRIORITY_LOW,
            delayMs,
            () => {
                this._scheduleCents();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _nextCentsDelayMs() {
        const now = GLib.DateTime.new_now_local();
        const today = this._resolveToday(now);

        if (!today)
            return this._delayUntilTomorrowMs(now);

        const [hour, minute] = today;
        const offWork = GLib.DateTime.new_local(
            now.get_year(), now.get_month(), now.get_day_of_month(),
            hour, minute, 0
        );
        const workStart = offWork.add_hours(-WORK_HOURS);
        const elapsedUs = now.difference(workStart);

        // 还没上班：金额维持 ¥0，等到 workStart 再开始算
        if (elapsedUs < 0)
            return Math.max(1, Math.floor(workStart.difference(now) / 1000));

        // 已下班：金额已满，刷到次日 0 点
        if (now.difference(offWork) >= 0)
            return this._delayUntilTomorrowMs(now);

        // 工作中：下一个整分钱翻转点（与 _update 同一套连续公式）
        const centsPerDay = Math.round(DAILY_SALARY * 100);
        const workDurationUs = WORK_HOURS * 3600 * 1000000;
        const currentCents = Math.floor(elapsedUs * centsPerDay / workDurationUs);
        const nextBoundaryUs = Math.ceil(
            (currentCents + 1) * workDurationUs / centsPerDay
        );
        return Math.max(1, Math.ceil((nextBoundaryUs - elapsedUs) / 1000));
    }

    _update() {
        const now = GLib.DateTime.new_now_local();

        // 特殊排班（按日期覆盖，优先级最高），null 表示当天休息
        const dateKey = now.format('%Y-%m-%d');
        const today = (dateKey in SPECIAL_DATES)
            ? SPECIAL_DATES[dateKey]
            : SCHEDULE[now.get_day_of_week()];

        // 休息日
        if (!today) {
            this._label.set_text(REST_TEXT);
            return;
        }

        const [hour, minute] = today;
        const offWork = GLib.DateTime.new_local(
            now.get_year(),
            now.get_month(),
            now.get_day_of_month(),
            hour,
            minute,
            0
        );

        // 上班时间 = 下班时间往前推 WORK_HOURS 小时
        const workStart = offWork.add_hours(-WORK_HOURS);

        const diffMicroseconds = offWork.difference(now);

        // 已过下班时间 -> 今日工资已全部到手，并提醒倒垃圾
        if (diffMicroseconds <= 0) {
            this._label.set_text(
                `${OFF_TEXT} · 今日 ¥${DAILY_SALARY.toFixed(2)} · ${AFTER_WORK_TIP}`
            );
            return;
        }

        const totalSeconds = Math.floor(diffMicroseconds / 1000000);
        const hours = Math.floor(totalSeconds / 3600);
        const minutes = Math.floor((totalSeconds % 3600) / 60);
        const seconds = totalSeconds % 60;

        const pad = n => String(n).padStart(2, '0');

        // 已挣金额：按已工作时长对齐到整分钱（与 _nextCentsDelayMs 的节奏一致）。
        // 每挣 ¥0.01 = WORK_HOURS*3600s / (DAILY_SALARY*100)，对 9h/¥400 ≈ 0.81s。
        // 用「已工作时长 * 分钱总数 / 工作总时长」向下取整，再除以 100 得到元。
        const elapsedMicroseconds = now.difference(workStart);
        const centsPerDay = Math.round(DAILY_SALARY * 100);
        let earnedCents = 0;
        if (elapsedMicroseconds > 0) {
            const workDurationMicroseconds = WORK_HOURS * 3600 * 1000000;
            earnedCents = Math.min(
                centsPerDay,
                Math.floor(elapsedMicroseconds * centsPerDay / workDurationMicroseconds)
            );
        }
        const earned = earnedCents / 100;

        this._label.set_text(
            `下班 ${pad(hours)}:${pad(minutes)}:${pad(seconds)} · 已挣 ¥${earned.toFixed(2)}`
        );
    }

    destroy() {
        if (this._secondsTimeoutId) {
            GLib.Source.remove(this._secondsTimeoutId);
            this._secondsTimeoutId = null;
        }
        if (this._centsTimeoutId) {
            GLib.Source.remove(this._centsTimeoutId);
            this._centsTimeoutId = null;
        }

        super.destroy();
    }
});

export default class WorkCountdownExtension extends Extension {
    enable() {
        this._indicator = new WorkCountdownIndicator();
        Main.panel.addToStatusArea(this.uuid, this._indicator);
    }

    disable() {
        if (this._indicator) {
            this._indicator.destroy();
            this._indicator = null;
        }
    }
}
