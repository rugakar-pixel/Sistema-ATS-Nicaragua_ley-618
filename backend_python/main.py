"""
Backend complementario en Python (FastAPI + google-genai + docxtpl) para VS Code.
Mantiene exactamente el mismo contrato JSON que el servidor Node/Express integrado.
"""

import json
import os
from typing import List, Optional
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from google import genai
from google.genai import types

app = FastAPI(title="ATS Nicaragua API (Ley 618)", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class Firmante(BaseModel):
    nombre: str
    cargo: str


class ConfiguracionInstitucional(BaseModel):
    institucion_cliente: str
    empresa_ejecutora: str
    supervision: str
    sector_industria: str
    codigo_formato: str
    normativa_aplicable: str


class DatosGenerales(BaseModel):
    proyecto: str
    actividad_principal: str
    ubicacion_tramo: str
    municipio: str
    fecha_periodo: str
    profundidad_excavacion_m: str
    condiciones_entorno: str


class FirmantesDoc(BaseModel):
    elaborado_por: Firmante
    revisado_por: Firmante


class ControlesEntorno(BaseModel):
    senalizacion_preventiva: List[str]
    controles_ingenieria_adicionales: List[str]
    plan_limpieza_y_cierre: List[str]
    equipos_y_recursos_area: List[str]


class PasoMatrizATS(BaseModel):
    paso_numero: int
    paso_tarea: str
    peligro_potencial: str
    acciones_criticas: str


class ResumenRecursos(BaseModel):
    personal_campo: List[str]
    equipos_herramientas: List[str]


class DocumentoATS(BaseModel):
    configuracion_institucional: ConfiguracionInstitucional
    datos_generales: DatosGenerales
    firmantes: FirmantesDoc
    epp_requerido: List[str]
    controles_especificos_entorno: ControlesEntorno
    matriz_ats: List[PasoMatrizATS] = Field(min_length=5, max_length=8)
    resumen_recursos: ResumenRecursos


class SolicitudATS(BaseModel):
    perfil: ConfiguracionInstitucional
    proyecto: str
    actividad_principal: str
    ubicacion_tramo: str
    municipio: str
    fecha_periodo: str
    profundidad_excavacion_m: Optional[str] = "No aplica"
    condiciones_entorno: Optional[str] = "Condiciones estándar"
    personal_campo: List[str] = []
    equipos_herramientas: List[str] = []
    elaborado_por: Firmante
    revisado_por: Firmante
    referencias_rag: list = []


@app.post("/api/ats/generate", response_model=DocumentoATS)
def generar_ats(req: SolicitudATS):
    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        raise HTTPException(status_code=500, detail="Falta GEMINI_API_KEY en el entorno.")

    client = genai.Client(api_key=api_key)
    system_instruction = (
        f"Eres Especialista en Higiene y Seguridad Laboral de Nicaragua (Ley No. 618 y Decreto No. 96-2007). "
        f"Sector: {req.perfil.sector_industria}. Aplica controles de ingeniería (ademados y acopio >= 0.80 m, LOTO), "
        f"controles administrativos (vigías, señalización, hidratación, letrinas) y EPP específico en 5 a 8 pasos."
    )

    prompt = (
        f"Genera el ATS estructurado para:\n"
        f"Institución: {req.perfil.institucion_cliente} | Ejecutora: {req.perfil.empresa_ejecutora}\n"
        f"Proyecto: {req.proyecto} | Actividad: {req.actividad_principal}\n"
        f"Tramo: {req.ubicacion_tramo} | Municipio: {req.municipio} | Periodo: {req.fecha_periodo}\n"
        f"Profundidad: {req.profundidad_excavacion_m} | Entorno: {req.condiciones_entorno}\n"
        f"Personal: {', '.join(req.personal_campo)} | Equipos: {', '.join(req.equipos_herramientas)}\n"
        f"Referencias RAG: {json.dumps(req.referencias_rag, ensure_ascii=False)}"
    )

    response = client.models.generate_content(
        model="gemini-2.5-flash",
        contents=prompt,
        config=types.GenerateContentConfig(
            system_instruction=system_instruction,
            response_mime_type="application/json",
            response_schema=DocumentoATS,
        ),
    )

    if not response.text:
        raise HTTPException(status_code=502, detail="Respuesta vacía de Gemini.")
    return json.loads(response.text)
