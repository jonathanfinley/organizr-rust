//! The Netdata item: up to seven charts, each with one number of a Netdata install, read
//! from its v3 API.

use std::collections::HashMap;

use axum::Extension;
use axum::extract::State;
use organizr_domain::GroupLevel;
use organizr_integrations::http::{Outbound, time_limit};
use organizr_integrations::netdata::{self, Failure, Install, Query, Reading, Source};
use organizr_settings::Settings;
use serde_json::{Map, Value, json};

use super::{Permissions, is_empty, no_requests, service_url};
use crate::caller::Caller;
use crate::envelope::Envelope;
use crate::handlers::choice::Choice;
use crate::handlers::fields::Refusal;
use crate::state::AppState;

/// The numbers of the charts.
const CHARTS: std::ops::RangeInclusive<usize> = 1..=7;

/// What the item answers when the install has no v3 API.
const NO_V3: &str = Failure::NoV3.text();

/// What must hold before a caller gets the item.
pub fn permissions() -> Permissions {
    Permissions {
        enabled: vec!["homepageNetdataEnabled".to_owned()],
        auth: vec!["homepageNetdataAuth".to_owned()],
        not_empty: vec!["netdataURL".to_owned()],
    }
}

/// A setting of a chart, for example `netdata3Title`.
fn of_chart(settings: &Settings, chart: usize, name: &str) -> Value {
    settings
        .get(&format!("netdata{chart}{name}"))
        .unwrap_or(Value::Null)
}

/// The number of a chart, as the page shows it.
struct Number {
    value: f64,
    /// How far along the scale the value is, from 0 to 100.
    percent: f64,
    max: f64,
    units: String,
}

/// The text of a setting as a number, or nothing when it is empty or no number.
fn as_number(setting: &Value) -> Option<f64> {
    setting
        .as_str()?
        .trim()
        .parse::<f64>()
        .ok()
        .filter(|number| number.is_finite())
}

/// The number of a chart from a reading. `max` is the highest value of the scale in the
/// unit of Netdata, or the highest value of the window when the setting has none.
fn number_of(reading: &Reading, max: Option<f64>) -> Number {
    let max = max.unwrap_or(reading.window_max);
    let percent = if matches!(reading.units.as_str(), "%" | "percentage") {
        reading.latest
    } else if max == 0.0 {
        0.0
    } else {
        reading.latest / max * 100.0
    };
    let (value, max, units) = netdata::scaled(reading.latest, max, &reading.units);
    Number {
        value,
        percent: percent.clamp(0.0, 100.0),
        max,
        units,
    }
}

/// The number of a custom chart from the data of its entry, or nothing without a value.
fn number_of_custom(data: &Map<String, Value>) -> Option<Number> {
    let value = data.get("value")?.as_f64()?;
    let max = match data.get("max") {
        Some(Value::Number(number)) => number.as_f64().unwrap_or(0.0),
        Some(Value::String(text)) => text.trim().parse().unwrap_or(0.0),
        _ => 0.0,
    };
    let units = match data.get("units") {
        Some(Value::String(text)) => text.clone(),
        Some(other) => other.to_string(),
        None => String::new(),
    };
    let percent = data.get("percent").and_then(Value::as_f64).unwrap_or(0.0);
    Some(Number {
        value,
        percent: percent.clamp(0.0, 100.0),
        max,
        units,
    })
}

/// What a request for the charts needs.
struct Asked<'a> {
    settings: &'a Settings,
    http: &'a Outbound,
    install: Install<'a>,
    /// The units of the contexts that the charts pick, or why the install did not
    /// give them. Nothing when no chart picks a context.
    units: Option<Result<HashMap<String, String>, Failure>>,
}

impl Asked<'_> {
    /// A setting of a chart as text.
    fn text(&self, chart: usize, name: &str) -> String {
        of_chart(self.settings, chart, name)
            .as_str()
            .unwrap_or_default()
            .trim()
            .to_owned()
    }

    /// The first reading of the queries. A query without data leaves the next one to
    /// try; any other failure ends it. A reading whose whole window is zero is kept
    /// only when no later query has one that is not: a Netdata in Docker has a
    /// `system.net` that answers only zeros. The context is the last one that was
    /// asked.
    async fn first_reading(&self, queries: &[Query]) -> Result<Reading, (Failure, String)> {
        let mut last = String::new();
        let mut zero = None;
        for query in queries {
            match self.install.read_query(self.http, query).await {
                Ok(reading) if reading.window_max == 0.0 && reading.latest == 0.0 => {
                    zero.get_or_insert(reading);
                }
                Ok(reading) => return Ok(reading),
                Err(failure) => {
                    last.clone_from(&query.context);
                    if failure != Failure::NoData {
                        return Err((failure, last));
                    }
                }
            }
        }
        zero.ok_or((Failure::NoData, last))
    }

    /// The unit of a context that a chart picks, empty when the install has none.
    fn units_of(&self, context: &str) -> Result<&str, Failure> {
        match &self.units {
            Some(Ok(units)) => Ok(units.get(context).map_or("", String::as_str)),
            Some(Err(failure)) => Err(*failure),
            None => Ok(""),
        }
    }

    /// The number of a chart from Netdata, or the text for why it has none.
    async fn number(&self, chart: usize, source: Option<Source>) -> Result<Number, String> {
        let instance = self.text(chart, "Instance");
        let max = as_number(&of_chart(self.settings, chart, "Max"));
        let (source, queries) = match source {
            None if self.text(chart, "Data").is_empty() => {
                return Err("Choose a data source in the settings".to_owned());
            }
            None => return Err("Unknown data source".to_owned()),
            Some(Source::Custom) => return self.custom(chart).await,
            Some(Source::Context) => {
                let context = self.text(chart, "Context");
                if context.is_empty() {
                    return Err("Choose a context in the settings".to_owned());
                }
                let query = netdata::picked_query(
                    &context,
                    &self.text(chart, "Dimensions"),
                    &instance,
                    self.units_of(&context)
                        .map_err(|failure| failure.text().to_owned())?,
                );
                (Source::Context, vec![query])
            }
            Some(source) => (source, netdata::queries(source, &instance)),
        };
        match self.first_reading(&queries).await {
            Ok(reading) => Ok(number_of(&reading, max)),
            Err((Failure::NoData, context)) => {
                // The processors, the memory and the swap space have no instance to blame.
                let names_instance = !instance.is_empty()
                    && !matches!(source, Source::Cpu | Source::RamUsed | Source::SwapUsed);
                Err(if names_instance {
                    format!("Netdata has no {instance} for {context}")
                } else {
                    format!("Netdata has no data for {context}")
                })
            }
            Err((failure, _)) => Err(failure.text().to_owned()),
        }
    }

    /// The number of a chart that the Admin wrote the request for.
    async fn custom(&self, chart: usize) -> Result<Number, String> {
        let custom = netdata::custom_definition(&self.settings.netdata_custom, chart)
            .map_err(str::to_owned)?;
        // An entry can name another install.
        let base = custom
            .netdata
            .as_deref()
            .map_or_else(|| self.install.url.to_owned(), service_url);
        let data = self.install.custom(self.http, &base, &custom).await;
        if data.is_empty() {
            return Err(Failure::NoAnswer.text().to_owned());
        }
        number_of_custom(&data).ok_or_else(|| "Netdata has no data for the custom chart".to_owned())
    }

    /// The color of a chart: its fixed color, or the one of its place on the scale.
    fn color(&self, chart: usize, percent: Option<f64>, reversed: bool) -> String {
        let colour = self.text(chart, "Colour");
        let is_color =
            (3..=8).contains(&colour.len()) && colour.bytes().all(|byte| byte.is_ascii_hexdigit());
        // Without a mode, a color that is set is the one to show.
        let is_fixed = is_color && self.text(chart, "ColorMode") != "value";
        if is_fixed {
            return format!("#{colour}");
        }
        let limit = |name: &str, default: f64| {
            as_number(&of_chart(self.settings, chart, name)).unwrap_or(default)
        };
        let (warning, critical) = if reversed {
            (limit("Warning", 30.0), limit("Critical", 10.0))
        } else {
            (limit("Warning", 70.0), limit("Critical", 90.0))
        };
        netdata::color_for(percent.unwrap_or(0.0), warning, critical, reversed).to_owned()
    }

    /// A chart as the page draws it, from its number or the text for why it has none.
    fn chart(&self, chart: usize, source: Option<Source>, result: Result<Number, String>) -> Value {
        let percent = result.as_ref().ok().map(|number| number.percent);
        let mut data = Map::new();
        // The page names a chart without a title after its slot.
        data.insert("number".to_owned(), json!(chart));
        for (field, name) in [
            ("title", "Title"),
            ("size", "Size"),
            ("lg", "lg"),
            ("md", "md"),
            ("sm", "sm"),
        ] {
            data.insert(field.to_owned(), of_chart(self.settings, chart, name));
        }
        let display = match self.text(chart, "Chart").as_str() {
            "gauge" => "gauge",
            "number" => "number",
            _ => "ring",
        };
        data.insert("display".to_owned(), json!(display));
        let reversed = source == Some(Source::DiskAvail);
        data.insert(
            "color".to_owned(),
            json!(self.color(chart, percent, reversed)),
        );
        match result {
            Ok(number) => {
                data.insert("value".to_owned(), json!(number.value));
                data.insert("units".to_owned(), json!(number.units));
                data.insert("percent".to_owned(), json!(number.percent));
                data.insert("max".to_owned(), json!(number.max));
            }
            Err(error) => {
                data.insert("value".to_owned(), Value::Null);
                data.insert("units".to_owned(), json!(""));
                data.insert("percent".to_owned(), Value::Null);
                data.insert("max".to_owned(), Value::Null);
                data.insert("error".to_owned(), json!(error));
            }
        }
        Value::Object(data)
    }
}

/// The answer of the item. PHP sends the address of Netdata as well. The page does not
/// use it, and it can name a host of the local network, so it stays empty (D-196).
fn answer(charts: Vec<Value>, error: Option<&str>) -> Envelope<Value> {
    let mut data = Map::new();
    data.insert("data".to_owned(), Value::Array(charts));
    data.insert("url".to_owned(), json!(""));
    if let Some(error) = error {
        data.insert("error".to_owned(), json!(error));
    }
    Envelope::success(Value::Object(data))
}

/// `GET /homepage/netdata/data`: the charts that are switched on, in their order.
pub async fn data(
    State(state): State<AppState>,
    Extension(caller): Extension<Caller>,
) -> Result<Envelope<Value>, Refusal> {
    let settings = state.settings();
    permissions().check(&settings, &caller)?;
    let http = &state
        .outbound_for(settings.netdata_use_custom_certificate)
        .ok_or_else(no_requests)?;

    let url = service_url(&settings.netdata_url);
    let install = Install {
        url: &url,
        timeout: time_limit(&settings.homepage_netdata_refresh.to_string()),
        never_check_certificate: settings.netdata_disable_cert_check,
        token: Some(&settings.netdata_token),
    };
    let mut asked = Asked {
        settings: &settings,
        http,
        install,
        units: None,
    };
    let on: Vec<usize> = CHARTS
        .filter(|chart| !is_empty(Some(&of_chart(&settings, *chart, "Enabled"))))
        .collect();
    if on.is_empty() {
        return Ok(answer(Vec::new(), None));
    }
    let mut charts = Vec::new();
    if let Err(failure) = install.is_v3(http).await {
        if failure == Failure::NoV3 {
            return Ok(answer(Vec::new(), Some(NO_V3)));
        }
        // The install cannot be asked, so every chart says why.
        for chart in on {
            let source = Source::of(&asked.text(chart, "Data"));
            let result = Err(failure.text().to_owned());
            charts.push(asked.chart(chart, source, result));
        }
        return Ok(answer(charts, None));
    }
    let picked: Vec<String> = on
        .iter()
        .filter(|chart| asked.text(**chart, "Data") == "context")
        .map(|chart| asked.text(*chart, "Context"))
        .filter(|context| !context.is_empty())
        .collect();
    if !picked.is_empty() {
        let ids: Vec<&str> = picked.iter().map(String::as_str).collect();
        asked.units = Some(install.units(http, &ids).await);
    }
    for chart in on {
        let source = Source::of(&asked.text(chart, "Data"));
        let result = asked.number(chart, source).await;
        charts.push(asked.chart(chart, source, result));
    }
    Ok(answer(charts, None))
}

/// The choices of the contexts of an install: the label names the context, its title
/// and its unit, the value is the id. They are sorted by id.
fn context_choices(contexts: &Value) -> Vec<Choice> {
    let mut choices: Vec<Choice> = contexts
        .get("contexts")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .map(|(id, context)| {
            let mut label = id.clone();
            if let Some(title) = context.get("title").and_then(Value::as_str) {
                label.push_str(" \u{2014} ");
                label.push_str(title);
            }
            if let Some(units) = context.get("units").and_then(Value::as_str) {
                label.push_str(" (");
                label.push_str(units);
                label.push(')');
            }
            Choice {
                label,
                value: id.clone(),
            }
        })
        .collect();
    choices.sort_by(|a, b| a.value.cmp(&b.value));
    choices
}

/// `GET /homepage/netdata/contexts`: the contexts of the install, for the picker of the
/// settings. It works while the item is off. The list is empty when Netdata is not set,
/// cannot be reached or has no v3 API.
pub async fn contexts(
    State(state): State<AppState>,
    Extension(caller): Extension<Caller>,
) -> Result<Envelope<Vec<Choice>>, Refusal> {
    caller.require(GroupLevel::ADMIN)?;
    let settings = state.settings();
    let url = service_url(&settings.netdata_url);
    if url.is_empty() {
        return Ok(Envelope::success(Vec::new()));
    }
    let Some(http) = state.outbound_for(settings.netdata_use_custom_certificate) else {
        return Ok(Envelope::success(Vec::new()));
    };
    let install = Install {
        url: &url,
        timeout: time_limit(&settings.homepage_netdata_refresh.to_string()),
        never_check_certificate: settings.netdata_disable_cert_check,
        token: Some(&settings.netdata_token),
    };
    if install.is_v3(&http).await.is_err() {
        return Ok(Envelope::success(Vec::new()));
    }
    let choices = match install.contexts(&http).await {
        Ok(contexts) => context_choices(&contexts),
        Err(_) => Vec::new(),
    };
    Ok(Envelope::success(choices))
}
