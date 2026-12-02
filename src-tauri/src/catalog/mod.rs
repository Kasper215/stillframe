use serde::{Deserialize, Serialize};
use serde_json::Value;

const API: &str = "https://aniliberty.top/api/v1";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnimeTitle {
    pub id: String,
    pub title: String,
    pub alternative_titles: Vec<String>,
    pub poster_url: Option<String>,
    pub synopsis: Option<String>,
    pub year: Option<u16>,
    pub genres: Vec<String>,
    pub episode_count: Option<u32>,
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnimeEpisode {
    pub id: String,
    pub number: u32,
    pub title: Option<String>,
    pub duration_seconds: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TitleDetails {
    pub title: AnimeTitle,
    pub episodes: Vec<AnimeEpisode>,
    pub franchise: Vec<AnimeTitle>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayableSource {
    pub url: String,
    pub quality: Option<String>,
    pub mime_type: Option<String>,
}

fn str_at(value: &Value, path: &[&str]) -> Option<String> {
    path.iter().try_fold(value, |v, key| v.get(*key))?.as_str().map(str::to_owned)
}

fn title_from(value: &Value) -> AnimeTitle {
    let id = value.get("id").map(|v| v.to_string().trim_matches('"').to_owned()).unwrap_or_default();
    let names = value.get("name").unwrap_or(&Value::Null);
    let mut alternatives = Vec::new();
    for key in ["english", "alternative"] {
        if let Some(name) = names.get(key).and_then(Value::as_str).filter(|s| !s.is_empty()) {
            alternatives.push(name.to_owned());
        }
    }
    let poster = value.get("poster").unwrap_or(&Value::Null);
    let poster_url = str_at(poster, &["optimized", "src"])
        .or_else(|| str_at(poster, &["src"]))
        .or_else(|| str_at(poster, &["thumbnail", "src"]))
        .map(|url| if url.starts_with('/') { format!("https://aniliberty.top{url}") } else { url });
    let genres = value.get("genres").and_then(Value::as_array).into_iter().flatten()
        .filter_map(|g| g.get("name").and_then(Value::as_str).map(str::to_owned)).collect();
    AnimeTitle {
        id: format!("aniliberty:{id}"),
        title: str_at(names, &["main"]).unwrap_or_else(|| "Без названия".into()),
        alternative_titles: alternatives,
        poster_url,
        synopsis: str_at(value, &["description", "string"]).or_else(|| str_at(value, &["description"])),
        year: value.get("year").and_then(Value::as_u64).map(|v| v as u16),
        genres,
        episode_count: value.get("episodes_total").and_then(Value::as_u64).map(|v| v as u32),
        source: "aniliberty".into(),
    }
}

async fn get(path: &str) -> Result<Value, String> {
    let response = reqwest::Client::new().get(format!("{API}{path}")).send().await.map_err(|e| e.to_string())?;
    let status = response.status();
    if !status.is_success() { return Err(format!("AniLiberty вернул HTTP {status}")); }
    response.json().await.map_err(|e| format!("Некорректный ответ AniLiberty: {e}"))
}

pub async fn search(query: String) -> Result<Vec<AnimeTitle>, String> {
    let query = urlencoding::encode(query.trim());
    let data = get(&format!("/app/search/releases?query={query}")).await?;
    Ok(data.as_array().into_iter().flatten().map(title_from).collect())
}

pub async fn latest() -> Result<Vec<AnimeTitle>, String> {
    let data = get("/anime/releases/latest?limit=24").await?;
    let rows = data.get("data").and_then(Value::as_array).or_else(|| data.as_array()).ok_or("В ответе AniLiberty нет списка релизов")?;
    Ok(rows.iter().map(title_from).collect())
}

pub async fn title(id: String) -> Result<TitleDetails, String> {
    let id = id.strip_prefix("aniliberty:").unwrap_or(&id);
    // The API's `include` query returns only the requested relationships, not
    // the release itself. Fetch the full release so the title metadata remains
    // available alongside its episodes and genres.
    let release = get(&format!("/anime/releases/{}", urlencoding::encode(id))).await?;
    let anime_title = title_from(&release);
    let episodes: Vec<AnimeEpisode> = release.get("episodes").and_then(Value::as_array).into_iter().flatten().enumerate().map(|(index, ep)| AnimeEpisode {
        id: ep.get("id").map(|v| v.to_string().trim_matches('"').to_owned()).unwrap_or_default(),
        number: ep.get("ordinal").and_then(Value::as_u64).map(|v| v as u32).unwrap_or(index as u32 + 1),
        title: str_at(ep, &["name", "main"]).or_else(|| ep.get("name").and_then(Value::as_str).map(str::to_owned)),
        duration_seconds: ep.get("duration").and_then(Value::as_u64).map(|v| v as u32),
    }).collect();
    let franchise_id = release.get("franchise").and_then(|v| v.get("id")).map(|v| v.to_string().trim_matches('"').to_owned());
    let franchise = if let Some(fid) = franchise_id {
        let data = get(&format!("/anime/franchises/{}", urlencoding::encode(&fid))).await?;
        data.get("releases").and_then(Value::as_array).into_iter().flatten().map(title_from).collect()
    } else { Vec::new() };
    Ok(TitleDetails { title: anime_title, episodes, franchise })
}

pub async fn episode_sources(episode_id: String) -> Result<Vec<PlayableSource>, String> {
    let id = episode_id.strip_prefix("aniliberty:").unwrap_or(&episode_id);
    let data = get(&format!("/anime/releases/episodes/{}", urlencoding::encode(id))).await?;
    let mut sources = Vec::new();
    for (field, quality) in [("hls_480", "480p"), ("hls_720", "720p"), ("hls_1080", "1080p")] {
        if let Some(url) = data.get(field).and_then(Value::as_str).filter(|url| !url.is_empty()) {
            sources.push(PlayableSource { url: url.to_owned(), quality: Some(quality.into()), mime_type: Some("application/vnd.apple.mpegurl".into()) });
        }
    }
    Ok(sources)
}
